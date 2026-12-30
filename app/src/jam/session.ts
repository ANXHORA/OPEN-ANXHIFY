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
 * the Android app joins: `realtime:jam:<lowercased code>`. Authority is decided
 * only from the server's `rooms.owner_id`, never from presence.
 */
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { toast } from '@/state/toast';
import { jamIdentity, invalidateJamBridge, type JamIdentity } from './bridge';
import { JAM_CONTROL_EVERYONE, JAM_CONTROL_OWNER, type JamControlMode } from './config';
import {
  estimateClockOffsetMs,
  isControlMode,
  jamEventType,
  jamTopic,
  normalizeRoomCode,
  parseJamEvent,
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

const NOT_SIGNED_IN = 'Sign in to ANXHORA ID to use Jam.';
const MAX_CHAT_LENGTH = 500;
const SEEN_EVENT_WINDOW = 512;
const CHAT_WINDOW = 256;

let client: SupabaseClient | null = null;
let me: JamIdentity | null = null;
let channel: RealtimeChannel | null = null;
let clockOffsetMs = 0;
let pendingControlMode: JamControlMode | null = null;
let lastAppliedServerTsMs = 0;
const seenEventIds: string[] = [];
const seenChatIds: string[] = [];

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

function clientFor(identity: JamIdentity): SupabaseClient {
  if (client) return client;
  client = createClient(identity.dataUrl, identity.dataAnonKey, {
    accessToken: async () => identity.accessToken,
    global: { headers: { Authorization: `Bearer ${identity.accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

function resetSocket(): void {
  if (channel && client) void client.removeChannel(channel).catch(() => undefined);
  channel = null;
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

function pushChat(line: JamChatLine): void {
  if (!line.text.trim() || seenChatIds.includes(line.id)) return;
  seenChatIds.push(line.id);
  while (seenChatIds.length > CHAT_WINDOW) seenChatIds.shift();
  useJam.setState((s) => ({ chat: [...s.chat, line].slice(-200) }));
}

function announceControlMode(mode: JamControlMode): void {
  if (!channel) return;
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
  void channel.send({ type: 'broadcast', event: 'CONTROL_MODE_CHANGED', payload: toWirePayload(payload) }).catch(() => undefined);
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
  const payload = (raw && typeof raw === 'object' && 'payload' in (raw as object) ? (raw as { payload: unknown }).payload : raw) as unknown;
  const event = parseJamEvent(payload);
  if (!event) return;
  const own = me?.userId;
  // Our own echo: broadcast.self = false should stop it, and this is the second line of defence.
  if (own && event.sender_id === own) return;

  if (type === 'CHAT') {
    const text = event.text?.trim() ?? '';
    if (!text) return;
    pushChat({
      id: event.event_id,
      senderId: event.sender_id ?? null,
      senderName: event.display_name ?? null,
      text,
      serverTsMs: event.server_ts_ms,
      mine: false,
    });
    return;
  }
  if (type === 'CONTROL_MODE_CHANGED') {
    if (isControlMode(event.control_mode)) {
      useJam.setState((s) => ({ controlMode: event.control_mode as JamControlMode, hostId: event.host_id ?? s.hostId }));
    }
    return;
  }
  if (!shouldApply(event.event_id, event.server_ts_ms, new Set(seenEventIds), lastAppliedServerTsMs)) return;
  seenEventIds.push(event.event_id);
  while (seenEventIds.length > SEEN_EVENT_WINDOW) seenEventIds.shift();
  lastAppliedServerTsMs = Math.max(lastAppliedServerTsMs, event.server_ts_ms);

  if (type === 'ROOM_ENDED') {
    toast('The host ended the room.');
    void useJam.getState().leave();
    return;
  }
  useJam.setState((s) => ({
    songId: event.song_id ?? s.songId,
    positionMs: event.position_ms,
    isPlaying: event.is_playing,
    serverTsMs: event.server_ts_ms,
    hostId: event.host_id ?? s.hostId,
    controlMode: isControlMode(event.control_mode) ? event.control_mode : s.controlMode,
  }));
}

async function refreshRoster(roomId: string): Promise<void> {
  if (!client) return;
  try {
    const { data, error } = await client.from('room_members').select('*').eq('room_id', roomId);
    if (error) return;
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
  if (!client) return;
  try {
    const { data, error } = await client.from('room_queue').select('*').eq('room_id', roomId);
    if (error) return;
    const queue = rowsOf(data).map((row) => ({
      id: typeof row.id === 'string' ? row.id : uid(),
      videoId:
        typeof row.video_id === 'string' ? row.video_id : typeof row.song_id === 'string' ? row.song_id : typeof row.youtube_id === 'string' ? row.youtube_id : null,
      title: typeof row.title === 'string' ? row.title : null,
    }));
    useJam.setState({ queue });
  } catch {
    /* best effort */
  }
}

async function refreshReactions(roomId: string): Promise<void> {
  if (!client) return;
  try {
    const { data, error } = await client.from('room_reactions').select('*').eq('room_id', roomId);
    if (!error) useJam.setState({ reactions: rowsOf(data).length });
  } catch {
    /* best effort */
  }
}

function attachSocket(room: JamRoom, identity: JamIdentity, createdMode: JamControlMode | null, displayName: string | null): void {
  resetSocket();
  const sb = clientFor(identity);
  const code = room.roomCode ?? '';
  seenEventIds.length = 0;
  seenChatIds.length = 0;
  lastAppliedServerTsMs = 0;

  const ch = sb.channel(jamTopic(code), {
    config: { broadcast: { self: false }, presence: { key: identity.userId } },
  });
  channel = ch;

  type Change = { new?: Record<string, unknown>; old?: Record<string, unknown> };
  const newest = (payload: unknown): Record<string, unknown> => {
    const p = (payload ?? {}) as Change;
    const next = p.new && Object.keys(p.new).length ? p.new : p.old;
    return next ?? {};
  };

  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, (payload) => {
    const row = roomOf(newest(payload));
    if (!row) return;
    if (row.status && /ended|expired|closed/i.test(row.status)) {
      toast('The host ended the room.');
      void useJam.getState().leave();
      return;
    }
    useJam.setState((s) => ({
      hostId: row.ownerId ?? s.hostId,
      title: row.title ?? s.title,
      songId: row.currentSongId,
      positionMs: row.currentPositionMs,
      isPlaying: row.isPlaying,
      serverTsMs: Date.now(),
      controlMode: row.guestControls === false ? JAM_CONTROL_OWNER : row.guestControls === true ? JAM_CONTROL_EVERYONE : s.controlMode,
    }));
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` }, () => {
    void refreshRoster(room.id);
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_queue', filter: `room_id=eq.${room.id}` }, () => {
    void refreshQueue(room.id);
  });
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages', filter: `room_id=eq.${room.id}` }, (payload) => {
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
    void refreshReactions(room.id);
  });

  ch.on('presence', { event: 'sync' }, () => {
    useJam.setState({ members: readPresence(ch.presenceState() as unknown as Record<string, unknown>) });
    // A new person is on the channel now: the host re-states the policy they missed.
    reannounceControlModeIfHost();
  });

  ch.on('broadcast', { event: 'CONTROL_MODE_CHANGED' }, ({ payload }) => handleBroadcast('CONTROL_MODE_CHANGED', payload));
  ch.on('broadcast', { event: 'CHAT' }, ({ payload }) => handleBroadcast('CHAT', payload));
  const playbackEvents: JamEventType[] = [
    'PLAY',
    'PAUSE',
    'SEEK',
    'NEXT',
    'PREVIOUS',
    'SONG_CHANGED',
    'HOST_CHANGED',
    'QUEUE_UPDATE',
    'ROOM_ENDED',
  ];
  for (const type of playbackEvents) {
    ch.on('broadcast', { event: type }, ({ payload }) => handleBroadcast(jamEventType(type) ?? type, payload));
  }

  ch.subscribe((status) => {
    useJam.setState({ connected: status === 'SUBSCRIBED' });
    if (status === 'SUBSCRIBED') {
      void ch.track({ user_id: identity.userId, display_name: displayName ?? 'Listener' }).catch(() => undefined);
      if (createdMode) {
        pendingControlMode = createdMode;
        flushPendingControlMode();
      }
    }
  });

  void refreshRoster(room.id);
  void refreshQueue(room.id);
  void refreshReactions(room.id);
}

function openRoom(room: JamRoom, identity: JamIdentity, createdMode: JamControlMode | null, displayName: string | null): void {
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
    serverTsMs: Date.now(),
    members: [],
    roster: [],
    queue: [],
    reactions: 0,
    chat: [],
    connected: false,
    busy: false,
    error: null,
  });
  attachSocket(room, identity, createdMode, displayName);
}

async function resolveIdentity(): Promise<JamIdentity | null> {
  const identity = await jamIdentity();
  if (!identity) return null;
  if (me && (me.accessToken !== identity.accessToken || me.dataUrl !== identity.dataUrl)) {
    // A refreshed data-project token: rebuild the client so REST and the socket both carry it.
    resetSocket();
    client = null;
  }
  me = identity;
  return identity;
}

/** Whether this browser may drive playback: server state only, "everyone" by default. */
export function jamCanControl(s: Pick<JamState, 'controlMode' | 'hostId' | 'viewerId'>): boolean {
  if (s.controlMode === JAM_CONTROL_EVERYONE) return true;
  return Boolean(s.hostId && s.viewerId && s.hostId === s.viewerId);
}

export const useJam = create<JamState>()((set, get) => ({
  ...EMPTY,

  clearError: () => set({ error: null }),

  async createRoom(title, controlMode) {
    set({ busy: true, error: null });
    try {
      const identity = await resolveIdentity();
      if (!identity) throw new Error(NOT_SIGNED_IN);
      const sb = clientFor(identity);
      const { data, error } = await sb.rpc('jam_create_room', { p_title: title.trim() || 'Listening Room' });
      if (error) throw error;
      const room = roomOf(rowsOf(data)[0]);
      if (!room || !room.roomCode) throw new Error('The room came back without a code.');
      if (controlMode === JAM_CONTROL_OWNER) {
        // Durable half of the policy; the broadcast is the live half.
        const result = await sb.rpc('jam_set_guest_controls', { p_room_id: room.id, p_enabled: false });
        if (result.error) console.warn('[jam] jam_set_guest_controls refused:', result.error.message);
      }
      openRoom(room, identity, controlMode, null);
      return true;
    } catch (error) {
      set({ busy: false, error: messageOf(error) });
      return false;
    }
  },

  async joinRoom(codeOrLink) {
    set({ busy: true, error: null });
    try {
      const code = normalizeRoomCode(codeOrLink) ?? normalizeRoomCode(codeOrLink.split(/[?#]/)[0]?.split('/').filter(Boolean).at(-1));
      if (!code) throw new Error('That does not look like a Jam code.');
      const identity = await resolveIdentity();
      if (!identity) throw new Error(NOT_SIGNED_IN);
      const sb = clientFor(identity);
      const { data, error } = await sb.rpc('jam_join_room', { p_code: code });
      if (error) {
        if (error.code === 'P0001' || /authentication required/i.test(error.message)) invalidateJamBridge();
        throw error;
      }
      const room = roomOf(rowsOf(data)[0]);
      if (!room) throw new Error('That room does not exist.');
      openRoom({ ...room, roomCode: room.roomCode ?? code }, identity, null, null);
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
      const payload: JamEventPayload = {
        event_id: uid(),
        position_ms: 0,
        is_playing: false,
        server_ts_ms: Date.now() + clockOffsetMs,
        sender_id: me.userId,
        room_code: s.roomCode,
        host_id: s.hostId,
      };
      if (channel) {
        await channel.send({ type: 'broadcast', event: 'ROOM_ENDED', payload: toWirePayload(payload) }).catch(() => undefined);
      }
      const { error } = await sb.rpc('jam_end_room', { p_room_id: s.roomId });
      if (error) set({ error: messageOf(error) });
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
    set({ controlMode: mode });
    announceControlMode(mode);
    if (s.roomId && client) {
      const { error } = await client.rpc('jam_set_guest_controls', { p_room_id: s.roomId, p_enabled: mode === JAM_CONTROL_EVERYONE });
      if (error) console.warn('[jam] jam_set_guest_controls refused:', error.message);
    }
  },

  async transferHost(toUser = null) {
    const s = get();
    if (!s.roomId || !client) return;
    const { data, error } = await client.rpc('jam_transfer_host', { p_room_id: s.roomId, p_to_user: toUser });
    if (error) {
      set({ error: messageOf(error) });
      return;
    }
    const id = typeof data === 'string' ? data.trim().replace(/^"|"$/g, '') : '';
    if (id) {
      set({ hostId: id });
      if (channel) {
        const payload: JamEventPayload = {
          event_id: uid(),
          position_ms: get().positionMs,
          is_playing: get().isPlaying,
          server_ts_ms: Date.now() + clockOffsetMs,
          sender_id: me?.userId ?? null,
          room_code: s.roomCode,
          host_id: id,
        };
        void channel.send({ type: 'broadcast', event: 'HOST_CHANGED', payload: toWirePayload(payload) }).catch(() => undefined);
      }
    } else {
      toast('No one else is in the room to take over.');
    }
  },

  async kick(userId) {
    const s = get();
    if (!s.roomId || !client) return;
    const { error } = await client.rpc('jam_kick_member', { p_room_id: s.roomId, p_user_id: userId });
    if (error) set({ error: messageOf(error) });
  },

  setPlaying(playing) {
    const s = get();
    if (!jamCanControl(s)) {
      toast('Only the host controls playback in this room.');
      return;
    }
    const event: JamEventPayload = {
      event_id: uid(),
      song_id: s.songId,
      position_ms: s.positionMs,
      is_playing: playing,
      server_ts_ms: Date.now() + clockOffsetMs,
      sender_id: me?.userId ?? null,
      room_code: s.roomCode,
    };
    // Applied locally at once; the echo is suppressed by sender_id so it cannot land twice.
    set({ isPlaying: playing, serverTsMs: event.server_ts_ms });
    if (channel) {
      void channel
        .send({ type: 'broadcast', event: playing ? 'PLAY' : 'PAUSE', payload: toWirePayload(event) })
        .catch(() => undefined);
    }
  },

  async sendChat(text) {
    const body = text.trim().slice(0, MAX_CHAT_LENGTH);
    if (!body) return;
    const s = get();
    const event: JamEventPayload = {
      event_id: uid(),
      position_ms: 0,
      is_playing: false,
      server_ts_ms: Date.now() + clockOffsetMs,
      sender_id: me?.userId ?? null,
      room_code: s.roomCode,
      text: body,
      display_name: 'You',
    };
    // Echoed locally at once: our own line never comes back (broadcast.self = false).
    pushChat({
      id: event.event_id,
      senderId: event.sender_id ?? null,
      senderName: event.display_name ?? null,
      text: body,
      serverTsMs: event.server_ts_ms,
      mine: true,
    });
    if (channel) {
      await channel.send({ type: 'broadcast', event: 'CHAT', payload: toWirePayload(event) }).catch(() => undefined);
    }
  },
}));

/** The room's live position, predicted from the last snapshot and the clock offset. */
export function jamLivePositionMs(s: Pick<JamState, 'positionMs' | 'isPlaying' | 'serverTsMs'>): number {
  if (!s.isPlaying) return Math.max(0, s.positionMs);
  const serverNow = Date.now() + clockOffsetMs;
  const elapsed = serverNow - s.serverTsMs;
  return elapsed < -2000 ? Math.max(0, s.positionMs) : Math.max(0, s.positionMs + Math.max(0, elapsed));
}

/** Seeds the clock offset from a server-supplied instant (the bridge/RPC round trip). */
export function adoptJamServerTime(serverMs: number): void {
  clockOffsetMs = estimateClockOffsetMs(serverMs, Date.now());
}
