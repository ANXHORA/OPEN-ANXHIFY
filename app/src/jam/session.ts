/**
 * One live Jam room on the web — the browser counterpart of
 * JamRealtimeSession.kt (Android).
 *
 * Durable state comes from the Supabase data project through the jam_* RPCs
 * (jam_create_room, jam_join_room, jam_set_guest_controls, jam_transfer_host,
 * jam_kick_member, jam_end_room, jam_expire_stale_rooms) and from
 * postgres_changes on rooms / room_members / room_queue / room_messages /
 * room_reactions filtered by the room id.
 *
 * Live state — presence, the control policy announcement, chat lines and
 * playback snapshots — rides Supabase Realtime Broadcast on the same channel
 * the Android app joins: `realtime:jam:<lowercased code>`.
 *
 * Trust model: Realtime Broadcast is not authenticated per sender, so nothing a
 * peer says is authoritative. `rooms.owner_id` (from the RPC / the rooms row)
 * is the only host. Policy changes and "room ended" are acted on only after the
 * rooms row confirms them; playback snapshots are accepted from the host, or
 * from any known room member while the policy is "everyone".
 *
 * The data-project token lives about an hour: the Supabase client asks
 * jamIdentity() on every request (which re-exchanges through the bridge when
 * the cached session is stale), a 401 / expired JWT re-exchanges once, and a
 * sign-out or an account switch drops the bridge cache and leaves the room.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { getAnxhoraSession, subscribeAnxhora } from '@/anxhora/session';
import { toast } from '@/state/toast';
import { invalidateJamBridge, jamIdentity, jwtSubject, type JamIdentity } from './bridge';
import { JAM_CONTROL_EVERYONE, JAM_CONTROL_OWNER, type JamControlMode } from './config';
import {
  clampServerTimestamp,
  estimateClockOffsetMs,
  isControlMode,
  isRoomOver,
  jamEventType,
  jamTopic,
  parseJamEvent,
  roomCodeFromInput,
  roomOf,
  shouldApply,
  toWirePayload,
  type JamEventPayload,
  type JamEventType,
  type JamRoom,
} from './protocol';

export interface JamMember {
  userId: string;
  displayName: string | null;
  connections: number;
}

export interface JamChatLine {
  id: string;
  senderId: string | null;
  senderName: string | null;
  text: string;
  serverTsMs: number;
  mine: boolean;
}

export interface JamQueueItem {
  id: string;
  videoId: string | null;
  title: string | null;
}

export interface JamState {
  roomId: string | null;
  roomCode: string | null;
  title: string | null;
  hostId: string | null;
  /** This browser's own user id, as the data-project token reports it. */
  viewerId: string | null;
  controlMode: JamControlMode;
  songId: string | null;
  /** Position at [serverTsMs] (on the server's clock), valid while paused; live position comes from jamLivePositionMs. */
  positionMs: number;
  isPlaying: boolean;
  serverTsMs: number;
  /** Who is on the channel (Realtime Presence). */
  members: JamMember[];
  /** Who the room_members table says is in the room. */
  roster: JamMember[];
  queue: JamQueueItem[];
  reactions: number;
  chat: JamChatLine[];
  connected: boolean;
  busy: boolean;
  error: string | null;

  createRoom: (title: string, controlMode: JamControlMode) => Promise<boolean>;
  joinRoom: (codeOrLink: string) => Promise<boolean>;
  leave: () => Promise<void>;
  endRoom: () => Promise<void>;
  setControlMode: (mode: JamControlMode) => Promise<void>;
  transferHost: (toUser?: string | null) => Promise<void>;
  kick: (userId: string) => Promise<void>;
  setPlaying: (playing: boolean) => void;
  sendChat: (text: string) => Promise<void>;
  clearError: () => void;
}

const NOT_SIGNED_IN = 'Jam is unavailable right now. Check your connection and try again.';
const MAX_CHAT_LENGTH = 500;
const SEEN_EVENT_WINDOW = 512;
const CHAT_WINDOW = 256;
/** Two copies of one chat line (broadcast + room_messages row) count as one within this window. */
const CHAT_DUPLICATE_WINDOW_MS = 20_000;

let client: SupabaseClient | null = null;
let clientToken: string | null = null;
let me: JamIdentity | null = null;
let channel: RealtimeChannel | null = null;
let clockOffsetMs = 0;
let clockSeededAt = 0;
let clockSeededForToken: string | null = null;
let pendingControlMode: JamControlMode | null = null;
let lastAppliedServerTsMs = 0;
const seenEventIds: string[] = [];
const seenChatIds: string[] = [];
const recentChatSignatures: { signature: string; at: number }[] = [];

const EMPTY = {
  roomId: null,
  roomCode: null,
  title: null,
  hostId: null,
  viewerId: null,
  controlMode: JAM_CONTROL_EVERYONE as JamControlMode,
  songId: null,
  positionMs: 0,
  isPlaying: false,
  serverTsMs: 0,
  members: [] as JamMember[],
  roster: [] as JamMember[],
  queue: [] as JamQueueItem[],
  reactions: 0,
  chat: [] as JamChatLine[],
  connected: false,
  busy: false,
  error: null as string | null,
};

const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function messageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    const message = (error as { message: string }).message;
    const code = (error as { code?: string }).code;
    if (code === '42501' || /permission|row-level security/i.test(message)) return 'You are not signed in, or not allowed in this room.';
    if (code === 'PGRST116' || /no rows|not found/i.test(message)) return 'That room does not exist.';
    return message;
  }
  return error instanceof Error ? error.message : 'The room service is having trouble. Try again shortly.';
}

/** A JWT that has expired, been invalidated, or a request refused with 401: the data token must be re-exchanged. */
function isTokenRejected(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: string; message?: string; status?: number };
  if (e.status === 401 || e.code === 'PGRST301' || e.code === 'PGRST303') return true;
  const message = String(e.message ?? '').toLowerCase();
  return (
    message.includes('jwt expired') ||
    message.includes('invalid jwt') ||
    message.includes('invalid token') ||
    message.includes('token is expired') ||
    message.includes('could not verify jwt')
  );
}

function dropClient(): void {
  if (client) void client.removeAllChannels().catch(() => undefined);
  client = null;
  clientToken = null;
  me = null;
  clockSeededForToken = null;
}

/**
 * The Supabase client for [identity]. Its accessToken callback asks the bridge
 * on every use, so REST calls never carry a token older than the one the cache
 * holds; a changed data token rebuilds the client and re-authenticates the
 * socket.
 */
function clientFor(identity: JamIdentity): SupabaseClient {
  if (client && clientToken === identity.accessToken) return client;
  if (client) {
    const old = client;
    void old.removeAllChannels().catch(() => undefined);
  }
  clientToken = identity.accessToken;
  client = createClient(identity.dataUrl, identity.dataAnonKey, {
    accessToken: async () => (await jamIdentity())?.accessToken ?? null,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

/** Seeds the Jam clock from the data server's Date header (a HEAD on its REST root). Best effort. */
async function syncJamClock(identity: JamIdentity): Promise<void> {
  try {
    const response = await fetch(`${identity.dataUrl}/rest/v1/`, { method: 'HEAD', headers: { apikey: identity.dataAnonKey } });
    const date = Date.parse(response.headers.get('Date') ?? '');
    if (Number.isFinite(date)) {
      adoptJamServerTime(date);
      clockSeededAt = Date.now();
    }
  } catch {
    /* keep whatever offset we have */
  }
}

interface Ready {
  sb: SupabaseClient;
  identity: JamIdentity;
}

async function ensureClient(forceFresh = false): Promise<Ready | null> {
  if (forceFresh) invalidateJamBridge();
  const identity = await jamIdentity();
  if (!identity || !identity.userId) return null;
  me = identity;
  const changed = clockSeededForToken !== identity.accessToken;
  if (changed) {
    // A newly exchanged token: its exchange carried the server's Date header.
    clockOffsetMs = estimateClockOffsetMs(identity.serverNowMs, Date.now());
    clockSeededAt = Date.now();
    clockSeededForToken = identity.accessToken;
  } else if (!clockSeededAt || Date.now() - clockSeededAt > 10 * 60_000) {
    void syncJamClock(identity);
  }
  const sb = clientFor(identity);
  if (changed && typeof sb.realtime?.setAuth === 'function') void sb.realtime.setAuth(identity.accessToken).catch(() => undefined);
  return { sb, identity };
}

type RpcResult = { data: unknown; error: unknown };

/** An RPC with one re-exchange when the data token was rejected (401 / expired JWT). */
async function rpc(name: string, args: Record<string, unknown>): Promise<RpcResult & { identity: JamIdentity | null }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ready = await ensureClient(attempt > 0);
    if (!ready) return { data: null, error: new Error(NOT_SIGNED_IN), identity: null };
    const { data, error } = await ready.sb.rpc(name, args);
    if (error && isTokenRejected(error) && attempt === 0) continue;
    return { data, error, identity: ready.identity };
  }
  return { data: null, error: new Error('The room service refused the session.'), identity: null };
}

function resetSocket(): void {
  const ch = channel;
  channel = null;
  if (ch && client) void client.removeChannel(ch).catch(() => undefined);
}

function rowsOf(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  return data && typeof data === 'object' ? [data as Record<string, unknown>] : [];
}

function readPresence(state: Record<string, unknown>): JamMember[] {
  return Object.entries(state)
    .map(([key, value]) => {
      const metas = Array.isArray(value) ? (value as Record<string, unknown>[]) : [value as Record<string, unknown>];
      const first = metas[0] ?? {};
      const userId = typeof first.user_id === 'string' && first.user_id ? first.user_id : key;
      return {
        userId,
        displayName: typeof first.display_name === 'string' && first.display_name ? first.display_name : null,
        connections: metas.length,
      };
    })
    .filter((m) => Boolean(m.userId));
}

/** This person's display name for chat and presence: the ANXHORA ID email's local part, else "Listener". */
export function jamDisplayName(): string {
  const session = getAnxhoraSession();
  // No ANXHORA ID: a guest, as on Android.
  if (!session) return 'Guest';
  const local = session.email?.split('@')[0]?.trim();
  return local && local.length > 0 ? local.slice(0, 32) : 'Listener';
}

function chatSignature(senderId: string | null, text: string): string {
  return `${senderId ?? ''}|${text.trim()}`;
}

function pushChat(line: JamChatLine): void {
  const text = line.text.trim();
  if (!text) return;
  if (seenChatIds.includes(line.id)) return;
  const now = Date.now();
  const signature = chatSignature(line.senderId, text);
  // The same line arrives twice — once as a CHAT broadcast, once as a room_messages row — with
  // different ids. One signature within the window means it is already shown.
  if (recentChatSignatures.some((entry) => entry.signature === signature && now - entry.at < CHAT_DUPLICATE_WINDOW_MS)) return;
  seenChatIds.push(line.id);
  while (seenChatIds.length > CHAT_WINDOW) seenChatIds.shift();
  recentChatSignatures.push({ signature, at: now });
  while (recentChatSignatures.length > CHAT_WINDOW) recentChatSignatures.shift();
  useJam.setState((s) => ({ chat: [...s.chat, { ...line, text }].slice(-200) }));
}

/** Whether [userId] is someone the server says belongs in this room (host, self, a member row or someone present). */
function isKnownMember(userId: string, s: Pick<JamState, 'viewerId' | 'hostId' | 'members' | 'roster'>): boolean {
  return (
    userId === s.viewerId ||
    userId === s.hostId ||
    s.members.some((m) => m.userId === userId) ||
    s.roster.some((m) => m.userId === userId)
  );
}

function endLocally(message: string): void {
  toast(message);
  void useJam.getState().leave();
}

// ---- Server confirmation ------------------------------------------------------------------

/** Re-reads rooms.guest_controls: the row is the policy's authority, not the announcement. */
async function confirmPolicy(): Promise<void> {
  const s = useJam.getState();
  const sb = client;
  if (!s.roomId || !sb) return;
  const { data, error } = await sb.from('rooms').select('guest_controls').eq('id', s.roomId).maybeSingle();
  if (error || !data) return;
  if (useJam.getState().roomId !== s.roomId) return;
  const guest = (data as { guest_controls?: unknown }).guest_controls;
  if (typeof guest === 'boolean') useJam.setState({ controlMode: guest ? JAM_CONTROL_EVERYONE : JAM_CONTROL_OWNER });
}

/** Re-reads rooms.owner_id after a HOST_CHANGED announcement. */
async function confirmHost(): Promise<void> {
  const s = useJam.getState();
  const sb = client;
  if (!s.roomId || !sb) return;
  const { data, error } = await sb.from('rooms').select('owner_id').eq('id', s.roomId).maybeSingle();
  if (error || !data) return;
  if (useJam.getState().roomId !== s.roomId) return;
  const owner = (data as { owner_id?: unknown }).owner_id;
  if (typeof owner === 'string' && owner) useJam.setState({ hostId: owner });
}

/** ROOM_ENDED is acted on only once the rooms row says the room is over. */
async function confirmEnded(): Promise<void> {
  const s = useJam.getState();
  const sb = client;
  if (!s.roomId || !sb) return;
  const { data, error } = await sb.from('rooms').select('status').eq('id', s.roomId).maybeSingle();
  if (useJam.getState().roomId !== s.roomId) return;
  if (error && !data) return;
  const status = (data as { status?: unknown } | null)?.status;
  if (isRoomOver(typeof status === 'string' ? status : null)) endLocally('The room has ended.');
}

/** Applies a rooms row (postgres_changes or a re-read) to the store. */
function applyRoomRow(row: JamRoom): void {
  const s = useJam.getState();
  if (!s.roomId || row.id !== s.roomId) return;
  if (isRoomOver(row.status)) {
    endLocally('The room has ended.');
    return;
  }
  useJam.setState((prev) => ({
    hostId: row.ownerId ?? prev.hostId,
    title: row.title ?? prev.title,
    songId: row.currentSongId,
    positionMs: row.currentPositionMs,
    isPlaying: row.isPlaying,
    serverTsMs: Date.now() + clockOffsetMs,
    controlMode: row.guestControls === false ? JAM_CONTROL_OWNER : row.guestControls === true ? JAM_CONTROL_EVERYONE : prev.controlMode,
  }));
}

function announceControlMode(mode: JamControlMode): void {
  const ch = channel;
  if (!ch) return;
  const s = useJam.getState();
  const payload: JamEventPayload = {
    event_id: uid(),
    position_ms: 0,
    is_playing: false,
    server_ts_ms: Date.now() + clockOffsetMs,
    sender_id: me?.userId ?? null,
    room_code: s.roomCode,
    control_mode: mode,
    host_id: s.hostId,
  };
  void ch.send({ type: 'broadcast', event: 'CONTROL_MODE_CHANGED', payload: toWirePayload(payload) }).catch(() => undefined);
}

/** Re-states the policy to the channel, host only — so a guest joining later hears it. */
function reannounceControlModeIfHost(): void {
  const s = useJam.getState();
  if (!me || s.hostId !== me.userId) return;
  announceControlMode(s.controlMode);
}

function flushPendingControlMode(): void {
  const mode = pendingControlMode;
  pendingControlMode = null;
  if (mode) announceControlMode(mode);
}

function handleBroadcast(type: JamEventType, raw: unknown): void {
  const payload = raw && typeof raw === 'object' && 'payload' in (raw as object) ? (raw as { payload: unknown }).payload : raw;
  const event = parseJamEvent(payload);
  if (!event) return;
  const s = useJam.getState();
  if (!s.roomId) return;
  const own = me?.userId ?? s.viewerId;
  // Our own echo: broadcast.self = false should stop it, and this is the second line of defence.
  if (own && event.sender_id === own) return;

  if (type === 'CHAT') {
    const text = event.text?.trim() ?? '';
    if (!text) return;
    pushChat({
      id: `chat:${event.event_id}`,
      senderId: event.sender_id ?? null,
      senderName: event.display_name?.trim() || null,
      text,
      serverTsMs: event.server_ts_ms,
      mine: false,
    });
    return;
  }

  // Everything below is authority-sensitive: Broadcast carries no verified sender.
  const sender = event.sender_id ?? null;
  const fromHost = Boolean(sender && s.hostId && sender === s.hostId);
  const member = Boolean(sender && isKnownMember(sender, s));

  if (type === 'CONTROL_MODE_CHANGED') {
    // Only the host may change the policy, and only the rooms row makes it so.
    if (!fromHost) return;
    void confirmPolicy();
    return;
  }

  if (type === 'HOST_CHANGED') {
    // Only the current host hands over, only to someone in the room; or the host tells you it is you.
    const next = event.host_id ?? sender;
    if (!next) return;
    if (!fromHost && next !== own) return;
    if (next !== own && !isKnownMember(next, s)) return;
    void confirmHost();
    return;
  }

  if (type === 'ROOM_ENDED') {
    // Not gated by the playback watermark: a skewed or fast host clock must not hide it.
    void confirmEnded();
    return;
  }

  // Playback snapshots: the host always; anyone in the room only while the policy is "everyone".
  if (!fromHost && !(s.controlMode === JAM_CONTROL_EVERYONE && member)) return;
  const now = Date.now();
  const serverTs = clampServerTimestamp(event.server_ts_ms, now, clockOffsetMs);
  if (!shouldApply(event.event_id, serverTs, new Set(seenEventIds), lastAppliedServerTsMs)) return;
  seenEventIds.push(event.event_id);
  while (seenEventIds.length > SEEN_EVENT_WINDOW) seenEventIds.shift();
  lastAppliedServerTsMs = Math.max(lastAppliedServerTsMs, serverTs);
  useJam.setState((prev) => ({
    songId: event.song_id ?? prev.songId,
    positionMs: Math.max(0, event.position_ms),
    isPlaying: event.is_playing,
    serverTsMs: serverTs,
  }));
}

async function refreshRoster(roomId: string): Promise<void> {
  const sb = client;
  if (!sb) return;
  try {
    const { data, error } = await sb.from('room_members').select('*').eq('room_id', roomId);
    if (error || useJam.getState().roomId !== roomId) return;
    const roster = rowsOf(data)
      .map((row) => ({
        userId: typeof row.user_id === 'string' ? row.user_id : '',
        displayName: typeof row.display_name === 'string' ? row.display_name : typeof row.name === 'string' ? row.name : null,
        connections: 1,
      }))
      .filter((m) => m.userId);
    useJam.setState({ roster });
  } catch {
    /* the member list from Presence still stands */
  }
}

async function refreshQueue(roomId: string): Promise<void> {
  const sb = client;
  if (!sb) return;
  try {
    const { data, error } = await sb.from('room_queue').select('*').eq('room_id', roomId);
    if (error || useJam.getState().roomId !== roomId) return;
    const queue = rowsOf(data).map((row) => ({
      id: typeof row.id === 'string' ? row.id : uid(),
      videoId:
        typeof row.video_id === 'string'
          ? row.video_id
          : typeof row.song_id === 'string'
            ? row.song_id
            : typeof row.youtube_id === 'string'
              ? row.youtube_id
              : null,
      title: typeof row.title === 'string' ? row.title : null,
    }));
    useJam.setState({ queue });
  } catch {
    /* best effort */
  }
}

async function refreshReactions(roomId: string): Promise<void> {
  const sb = client;
  if (!sb) return;
  try {
    const { data, error } = await sb.from('room_reactions').select('*').eq('room_id', roomId);
    if (!error && useJam.getState().roomId === roomId) useJam.setState({ reactions: rowsOf(data).length });
  } catch {
    /* best effort */
  }
}

function attachSocket(room: JamRoom, identity: JamIdentity, createdMode: JamControlMode | null): void {
  resetSocket();
  const sb = clientFor(identity);
  const code = room.roomCode ?? '';
  seenEventIds.length = 0;
  seenChatIds.length = 0;
  recentChatSignatures.length = 0;
  lastAppliedServerTsMs = 0;
  const displayName = jamDisplayName();

  const ch = sb.channel(jamTopic(code), {
    config: { broadcast: { self: false }, presence: { key: identity.userId } },
  });
  channel = ch;
  /** Every callback below is ignored once [ch] is no longer the live channel. */
  const live = (): boolean => channel === ch && useJam.getState().roomId === room.id;

  type Change = { new?: Record<string, unknown>; old?: Record<string, unknown> };
  const newest = (payload: unknown): Record<string, unknown> => {
    const p = (payload ?? {}) as Change;
    const next = p.new && Object.keys(p.new).length ? p.new : p.old;
    return next ?? {};
  };

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, (payload) => {
    if (!live()) return;
    const row = roomOf(newest(payload));
    if (row) applyRoomRow(row);
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` }, () => {
    if (live()) void refreshRoster(room.id);
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_queue', filter: `room_id=eq.${room.id}` }, () => {
    if (live()) void refreshQueue(room.id);
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages', filter: `room_id=eq.${room.id}` }, (payload) => {
    if (!live()) return;
    const row = newest(payload);
    const text = typeof row.text === 'string' ? row.text : typeof row.content === 'string' ? row.content : typeof row.message === 'string' ? row.message : '';
    if (!text.trim()) return;
    const senderId = typeof row.user_id === 'string' ? row.user_id : typeof row.sender_id === 'string' ? row.sender_id : null;
    pushChat({
      id: typeof row.id === 'string' ? `msg:${row.id}` : `msg:${uid()}`,
      senderId,
      senderName: typeof row.display_name === 'string' ? row.display_name : null,
      text: text.trim(),
      serverTsMs: Date.parse(String(row.created_at ?? '')) || Date.now(),
      mine: senderId !== null && senderId === identity.userId,
    });
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_reactions', filter: `room_id=eq.${room.id}` }, () => {
    if (live()) void refreshReactions(room.id);
  });

  ch.on('presence', { event: 'sync' }, () => {
    if (!live()) return;
    useJam.setState({ members: readPresence(ch.presenceState() as unknown as Record<string, unknown>) });
    // A new person is on the channel now: the host re-states the policy they missed.
    reannounceControlModeIfHost();
  });

  ch.on('broadcast', { event: 'CONTROL_MODE_CHANGED' }, ({ payload }) => {
    if (live()) handleBroadcast('CONTROL_MODE_CHANGED', payload);
  });
  ch.on('broadcast', { event: 'CHAT' }, ({ payload }) => {
    if (live()) handleBroadcast('CHAT', payload);
  });
  const playbackEvents: JamEventType[] = ['PLAY', 'PAUSE', 'SEEK', 'NEXT', 'PREVIOUS', 'SONG_CHANGED', 'HOST_CHANGED', 'QUEUE_UPDATE', 'ROOM_ENDED'];
  for (const type of playbackEvents) {
    const known = jamEventType(type) ?? type;
    ch.on('broadcast', { event: type }, ({ payload }) => {
      if (live()) handleBroadcast(known, payload);
    });
  }

  ch.subscribe((status) => {
    if (channel !== ch) return;
    useJam.setState({ connected: status === 'SUBSCRIBED' });
    if (status === 'SUBSCRIBED') {
      void ch.track({ user_id: identity.userId, display_name: displayName }).catch(() => undefined);
      if (createdMode) {
        pendingControlMode = createdMode;
        flushPendingControlMode();
      }
      // The data token lives about an hour: re-auth the socket when the bridge hands out a new one.
      const expiresIn = identity.expiresAtMs - Date.now();
      if (expiresIn > 0) {
        window.setTimeout(() => {
          if (channel !== ch) return;
          void jamIdentity().then((fresh) => {
            if (fresh && channel === ch) void sb.realtime.setAuth(fresh.accessToken).catch(() => undefined);
          });
        }, Math.max(5_000, expiresIn - 60_000));
      }
    }
  });

  void refreshRoster(room.id);
  void refreshQueue(room.id);
  void refreshReactions(room.id);
}

function openRoom(room: JamRoom, identity: JamIdentity, createdMode: JamControlMode | null): void {
  const code = room.roomCode ?? '';
  const controlMode: JamControlMode = createdMode ?? (room.guestControls === false ? JAM_CONTROL_OWNER : JAM_CONTROL_EVERYONE);
  useJam.setState({
    roomId: room.id,
    roomCode: code || null,
    title: room.title,
    hostId: room.ownerId,
    viewerId: identity.userId,
    controlMode,
    songId: room.currentSongId,
    positionMs: room.currentPositionMs,
    isPlaying: room.isPlaying,
    serverTsMs: Date.now() + clockOffsetMs,
    members: [],
    roster: [],
    queue: [],
    reactions: 0,
    chat: [],
    connected: false,
    busy: false,
    error: null,
  });
  attachSocket(room, identity, createdMode);
}

/** Whether this browser may drive playback: server state only, "everyone" by default. */
export function jamCanControl(s: Pick<JamState, 'controlMode' | 'hostId' | 'viewerId'>): boolean {
  if (s.controlMode === JAM_CONTROL_EVERYONE) return true;
  return Boolean(s.hostId && s.viewerId && s.hostId === s.viewerId);
}

/** The room's live position (ms), predicted from the last snapshot and the Jam clock offset. */
export function jamLivePositionMs(s: Pick<JamState, 'positionMs' | 'isPlaying' | 'serverTsMs'>): number {
  if (!s.isPlaying) return Math.max(0, s.positionMs);
  const serverNow = Date.now() + clockOffsetMs;
  const elapsed = serverNow - s.serverTsMs;
  return elapsed < -2000 ? Math.max(0, s.positionMs) : Math.max(0, s.positionMs + Math.max(0, elapsed));
}

/** Seeds the clock offset from a server-supplied instant (the bridge's / data server's Date header). */
export function adoptJamServerTime(serverMs: number): void {
  clockOffsetMs = estimateClockOffsetMs(serverMs, Date.now());
  clockSeededAt = Date.now();
}

/** The current Jam clock offset in ms (server − local); 0 until seeded. */
export function jamClockOffsetMs(): number {
  return clockOffsetMs;
}

export const useJam = create<JamState>()((set, get) => ({
  ...EMPTY,

  clearError: () => set({ error: null }),

  async createRoom(title, controlMode) {
    set({ busy: true, error: null });
    try {
      const created = await rpc('jam_create_room', { p_title: title.trim() || 'Listening Room' });
      if (created.error) throw created.error;
      const identity = created.identity;
      if (!identity) throw new Error(NOT_SIGNED_IN);
      const room = roomOf(rowsOf(created.data)[0]);
      if (!room || !room.roomCode) throw new Error('The room came back without a code.');
      let effective: JamControlMode = JAM_CONTROL_EVERYONE;
      if (controlMode === JAM_CONTROL_OWNER) {
        // The policy is only real once the row says so; if that write fails, the room stays "everyone".
        const policy = await rpc('jam_set_guest_controls', { p_room_id: room.id, p_enabled: false });
        if (policy.error) {
          console.warn('[jam] jam_set_guest_controls refused:', messageOf(policy.error));
          toast('The room was created, but “Only host” could not be saved — everyone can control for now.');
        } else {
          effective = JAM_CONTROL_OWNER;
        }
      }
      openRoom(room, identity, effective);
      return true;
    } catch (error) {
      set({ busy: false, error: messageOf(error) });
      return false;
    }
  },

  async joinRoom(codeOrLink) {
    set({ busy: true, error: null });
    try {
      const code = roomCodeFromInput(codeOrLink);
      if (!code) throw new Error('That does not look like a Jam code.');
      const joined = await rpc('jam_join_room', { p_code: code });
      if (joined.error) throw joined.error;
      const identity = joined.identity;
      if (!identity) throw new Error(NOT_SIGNED_IN);
      const room = roomOf(rowsOf(joined.data)[0]);
      if (!room) throw new Error('That room does not exist.');
      openRoom({ ...room, roomCode: room.roomCode ?? code }, identity, null);
      return true;
    } catch (error) {
      set({ busy: false, error: messageOf(error) });
      return false;
    }
  },

  async leave() {
    resetSocket();
    pendingControlMode = null;
    lastAppliedServerTsMs = 0;
    seenEventIds.length = 0;
    seenChatIds.length = 0;
    recentChatSignatures.length = 0;
    set({ ...EMPTY });
  },

  async endRoom() {
    const s = get();
    if (!s.roomId || !me) return;
    if (s.hostId !== me.userId) {
      toast('Only the host can end the room.');
      return;
    }
    const sb = client;
    if (sb) {
      // The row first: guests and phones act on "ended" only once it is true.
      const ended = await rpc('jam_end_room', { p_room_id: s.roomId });
      if (ended.error) {
        set({ error: messageOf(ended.error) });
        return;
      }
      const payload: JamEventPayload = {
        event_id: uid(),
        position_ms: 0,
        is_playing: false,
        server_ts_ms: Date.now() + clockOffsetMs,
        sender_id: me.userId,
        room_code: s.roomCode,
        host_id: s.hostId,
      };
      const ch = channel;
      if (ch) await ch.send({ type: 'broadcast', event: 'ROOM_ENDED', payload: toWirePayload(payload) }).catch(() => undefined);
    }
    await get().leave();
  },

  async setControlMode(mode) {
    const s = get();
    if (!me || s.hostId !== me.userId) {
      toast('Only the host can change who controls playback.');
      return;
    }
    if (s.controlMode === mode) return;
    if (!s.roomId) return;
    // Write first; announce only what the row now says.
    const policy = await rpc('jam_set_guest_controls', { p_room_id: s.roomId, p_enabled: mode === JAM_CONTROL_EVERYONE });
    if (policy.error) {
      set({ error: messageOf(policy.error) });
      return;
    }
    set({ controlMode: mode });
    announceControlMode(mode);
  },

  async transferHost(toUser = null) {
    const s = get();
    if (!s.roomId) return;
    const moved = await rpc('jam_transfer_host', { p_room_id: s.roomId, p_to_user: toUser });
    if (moved.error) {
      set({ error: messageOf(moved.error) });
      return;
    }
    const id = typeof moved.data === 'string' ? moved.data.trim().replace(/^"|"$/g, '') : '';
    if (!id) {
      toast('No one else is in the room to take over.');
      return;
    }
    set({ hostId: id });
    const ch = channel;
    if (ch) {
      const payload: JamEventPayload = {
        event_id: uid(),
        position_ms: get().positionMs,
        is_playing: get().isPlaying,
        server_ts_ms: Date.now() + clockOffsetMs,
        sender_id: me?.userId ?? null,
        room_code: s.roomCode,
        host_id: id,
      };
      void ch.send({ type: 'broadcast', event: 'HOST_CHANGED', payload: toWirePayload(payload) }).catch(() => undefined);
    }
  },

  async kick(userId) {
    const s = get();
    if (!s.roomId) return;
    const kicked = await rpc('jam_kick_member', { p_room_id: s.roomId, p_user_id: userId });
    if (kicked.error) set({ error: messageOf(kicked.error) });
  },

  setPlaying(playing) {
    const s = get();
    if (!jamCanControl(s)) {
      toast('Only the host controls playback in this room.');
      return;
    }
    // A pause carries the live position, so a later resume starts from where the music actually was.
    const liveMs = jamLivePositionMs(s);
    const nowServer = Date.now() + clockOffsetMs;
    const event: JamEventPayload = {
      event_id: uid(),
      song_id: s.songId,
      position_ms: liveMs,
      is_playing: playing,
      server_ts_ms: nowServer,
      sender_id: me?.userId ?? null,
      room_code: s.roomCode,
    };
    set({ isPlaying: playing, positionMs: liveMs, serverTsMs: nowServer });
    const ch = channel;
    if (ch) {
      void ch.send({ type: 'broadcast', event: playing ? 'PLAY' : 'PAUSE', payload: toWirePayload(event) }).catch(() => undefined);
    }
  },

  async sendChat(text) {
    const body = text.trim().slice(0, MAX_CHAT_LENGTH);
    if (!body) return;
    const s = get();
    const displayName = jamDisplayName();
    const event: JamEventPayload = {
      event_id: uid(),
      position_ms: 0,
      is_playing: false,
      server_ts_ms: Date.now() + clockOffsetMs,
      sender_id: me?.userId ?? null,
      room_code: s.roomCode,
      text: body,
      display_name: displayName,
    };
    // Echoed locally at once: our own line never comes back (broadcast.self = false).
    pushChat({
      id: `chat:${event.event_id}`,
      senderId: event.sender_id ?? null,
      senderName: displayName,
      text: body,
      serverTsMs: event.server_ts_ms,
      mine: true,
    });
    const ch = channel;
    if (ch) await ch.send({ type: 'broadcast', event: 'CHAT', payload: toWirePayload(event) }).catch(() => undefined);
  },
}));

// ---- ANXHORA ID changes -------------------------------------------------------------------

/**
 * Signing out, or a different ANXHORA ID signing in, must not leave this
 * browser acting as the previous account: the bridge cache is dropped and the
 * room is left. A plain token refresh for the same account re-exchanges and
 * rejoins instead.
 */
let lastIdToken: string | null = getAnxhoraSession()?.accessToken ?? null;
let lastIdSubject: string | null = lastIdToken ? jwtSubject(lastIdToken) : null;

subscribeAnxhora(() => {
  const token = getAnxhoraSession()?.accessToken ?? null;
  if (token === lastIdToken) return;
  const subject = token ? jwtSubject(token) : null;
  const switched = subject !== lastIdSubject;
  lastIdToken = token;
  lastIdSubject = subject;

  invalidateJamBridge();
  resetSocket();
  dropClient();

  const s = useJam.getState();
  if (s.roomId && switched && token) {
    // A different account signed in: the old one's room is not theirs to stay in.
    void s.leave();
    return;
  }
  if (s.roomId && s.roomCode) {
    // Same account with a fresh token, or signed out (the room goes on as a guest): get a
    // fresh data-project session and rejoin.
    if (!token) toast('Signed out of ANXHORA ID — you are in the Jam room as a guest now.');
    void s.joinRoom(s.roomCode);
  }
});
