/**
 * Jam's wire vocabulary and playback arithmetic — pure, ported one-for-one
 * from the Android realtime session so a phone and a browser in the same room
 * agree on every event:
 *
 *  - JamEvent.kt: one payload shape for every event, every field present
 *    (snake_case), `event_id` mandatory or the event is dropped.
 *  - PlaybackSync.kt: position is predicted from (position, server_ts, clock
 *    offset); an event older than the last applied one is stale; an already
 *    applied id is a redelivery.
 *  - JamRoomCode.kt: a code is 6–8 characters of A-Z0-9.
 */
import { JAM_INVITE_BASE, type JamControlMode } from './config';

export const JAM_EVENT_TYPES = [
  'PLAY',
  'PAUSE',
  'SEEK',
  'NEXT',
  'PREVIOUS',
  'QUEUE_UPDATE',
  'SONG_CHANGED',
  'HOST_CHANGED',
  'CONTROL_MODE_CHANGED',
  'CHAT',
  'ROOM_ENDED',
] as const;

export type JamEventType = (typeof JAM_EVENT_TYPES)[number];

/** Realtime's topic for a room: `realtime:jam:<lowercased code>` (RealtimeProtocol.channel). */
export function jamTopic(roomCode: string): string {
  return `jam:${roomCode.trim().toLowerCase()}`;
}

export interface JamEventPayload {
  event_id: string;
  song_id?: string | null;
  position_ms: number;
  is_playing: boolean;
  server_ts_ms: number;
  sender_id?: string | null;
  room_code?: string | null;
  control_mode?: string | null;
  host_id?: string | null;
  text?: string | null;
  display_name?: string | null;
}

/** Case-insensitive, total, never throws: the wire is untrusted input. */
export function jamEventType(raw: unknown): JamEventType | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const needle = raw.trim().toUpperCase();
  return (JAM_EVENT_TYPES as readonly string[]).includes(needle) ? (needle as JamEventType) : null;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? v
    : typeof v === 'string' && v.trim() && Number.isFinite(Number(v))
      ? Number(v)
      : 0;
const bool = (v: unknown): boolean => v === true || v === 'true';

/** Parses a broadcast payload; null when `event_id` is absent (it could not be de-duplicated). */
export function parseJamEvent(raw: unknown): JamEventPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const json = raw as Record<string, unknown>;
  const eventId = str(json.event_id);
  if (!eventId || !eventId.trim()) return null;
  return {
    event_id: eventId,
    song_id: str(json.song_id),
    position_ms: Math.trunc(num(json.position_ms)),
    is_playing: bool(json.is_playing),
    server_ts_ms: Math.trunc(num(json.server_ts_ms)),
    sender_id: str(json.sender_id),
    room_code: str(json.room_code),
    control_mode: str(json.control_mode),
    host_id: str(json.host_id),
    text: str(json.text),
    display_name: str(json.display_name),
  };
}

/** Drops null/undefined so the wire carries only what the event has. */
export function toWirePayload(event: JamEventPayload): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(event)) if (value !== null && value !== undefined) out[key] = value;
  return out;
}

/** The room-code contract: 6–8 characters of A-Z and 0-9, after trim + uppercase. */
const CODE_PATTERN = /^[A-Z0-9]{6,8}$/;

export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const candidate = raw.trim().toUpperCase();
  return CODE_PATTERN.test(candidate) ? candidate : null;
}

export function isValidRoomCode(code: string | null | undefined): boolean {
  return normalizeRoomCode(code) !== null;
}

/**
 * Stricter check for a *bare* path segment (https://anxhify.anxhora.shop/ABC123):
 * the server's codes carry at least one digit, so an ordinary unknown word
 * like /artist or /spotfy is a 404, not a Jam invite.
 */
export function looksLikeInviteCode(raw: string | null | undefined): boolean {
  const code = normalizeRoomCode(raw);
  return code !== null && /\d/.test(code);
}

/** The invite link the Android app shares: https://anxhify.anxhora.shop/<CODE>. */
export function jamInviteLink(code: string): string {
  return `${JAM_INVITE_BASE}/${code.toUpperCase()}`;
}

/**
 * Pulls a room code out of anything a person might paste: a bare code, a full
 * invite URL, or a scheme-less paste ("anxhify.anxhora.shop/ABC123",
 * "anxhify.anxhora.shop/jam/ABC123"). The one parser the Join button and
 * joinRoom both use — so what the button accepts is what joining accepts.
 */
export function roomCodeFromInput(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const bare = normalizeRoomCode(text);
  if (bare) return bare;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    const parts = url.pathname.split('/').filter(Boolean);
    const last = parts.at(-1);
    return last ? normalizeRoomCode(decodeURIComponent(last)) : null;
  } catch {
    return null;
  }
}

export function isControlMode(value: unknown): value is JamControlMode {
  return value === 'everyone' || value === 'owner';
}

// ---- PlaybackSync.kt ----------------------------------------------------------------------

export const DRIFT_TOLERANCE_MS = 750;
export const FUTURE_TOLERANCE_MS = 2000;

/** The offset to add to a local clock reading to get the server's. */
export function estimateClockOffsetMs(serverMs: number, localMs: number): number {
  return serverMs - localMs;
}

export interface PlaybackSnapshot {
  positionMs: number;
  isPlaying: boolean;
  serverTsMs: number;
}

/** The position the room should be at now: `position + ((localNow + offset) - serverTs)` while playing. */
export function targetPositionMs(snapshot: PlaybackSnapshot, nowLocalMs: number, offsetMs: number): number {
  if (!snapshot.isPlaying) return Math.max(0, snapshot.positionMs);
  const serverNowMs = nowLocalMs + offsetMs;
  const elapsedMs = serverNowMs - snapshot.serverTsMs;
  if (elapsedMs < -FUTURE_TOLERANCE_MS) return Math.max(0, snapshot.positionMs);
  return Math.max(0, snapshot.positionMs + Math.max(0, elapsedMs));
}

export function needsResync(localPositionMs: number, targetMs: number): boolean {
  return Math.abs(localPositionMs - targetMs) > DRIFT_TOLERANCE_MS;
}

/**
 * Clamps a sender's timestamp to what this client's server-clock estimate
 * allows: a peer whose clock runs fast cannot push the watermark into the
 * future and so swallow every later event.
 */
export function clampServerTimestamp(serverTsMs: number, nowLocalMs: number, offsetMs: number, toleranceMs = FUTURE_TOLERANCE_MS): number {
  if (!Number.isFinite(serverTsMs) || serverTsMs <= 0) return nowLocalMs + offsetMs;
  const latestAllowed = nowLocalMs + offsetMs + toleranceMs;
  return Math.min(serverTsMs, latestAllowed);
}

/** Whether an inbound playback event should be applied (not a redelivery, not strictly older). */
export function shouldApply(eventId: string, serverTsMs: number, seenEventIds: ReadonlySet<string>, lastAppliedServerTsMs: number): boolean {
  if (!eventId.trim()) return false;
  if (seenEventIds.has(eventId)) return false;
  if (serverTsMs < lastAppliedServerTsMs) return false;
  return true;
}

// ---- Room rows ----------------------------------------------------------------------------

export interface JamRoom {
  id: string;
  roomCode: string | null;
  ownerId: string | null;
  title: string | null;
  currentSongId: string | null;
  currentPositionMs: number;
  isPlaying: boolean;
  guestControls: boolean | null;
  maxParticipants: number | null;
  status: string | null;
}

/** Tolerant read of a `rooms` row (RPC result or postgres_changes row). */
export function roomOf(raw: unknown): JamRoom | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = str(row.id);
  if (!id) return null;
  return {
    id,
    roomCode: str(row.room_code),
    ownerId: str(row.owner_id),
    title: str(row.title),
    currentSongId: str(row.current_song_id),
    currentPositionMs: Math.trunc(num(row.current_position_ms)),
    isPlaying: bool(row.is_playing),
    guestControls: typeof row.guest_controls === 'boolean' ? row.guest_controls : null,
    maxParticipants: row.max_participants == null ? null : Math.trunc(num(row.max_participants)),
    status: str(row.status),
  };
}

/** Whether a room status means the room is over. */
export function isRoomOver(status: string | null | undefined): boolean {
  return typeof status === 'string' && /ended|expired|closed/i.test(status);
}
