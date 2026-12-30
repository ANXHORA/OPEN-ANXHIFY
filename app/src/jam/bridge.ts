/**
 * Exchanges an ANXHORA ID token for an ANXHIFY data-project session — the
 * browser port of JamBridge.kt.
 *
 *   POST https://api.anxhora.shop/v1/jam/session   Authorization: Bearer <ANXHORA ID access_token>
 *   → { data_url, data_anon_key, access_token, user_id, expires_in, error?, detail? }
 *
 * The returned `access_token` is a JWT for the DATA project (not the ID
 * project) and its `sub` is the identity every jam_* RPC keys on, so the user
 * id is read from that token (falling back to `user_id`), exactly as JamBridge
 * does: the two can disagree if the data project already had a user under a
 * different id, and `rooms.owner_id` follows the token's `sub`.
 */
import { getAnxhoraSession } from '@/anxhora/session';
import { JAM_BRIDGE_URL } from './config';

export interface JamIdentity {
  dataUrl: string;
  dataAnonKey: string;
  accessToken: string;
  userId: string;
  expiresAtMs: number;
}

interface SessionResponse {
  data_url?: string;
  data_anon_key?: string;
  access_token?: string;
  user_id?: string;
  expires_in?: number;
  error?: string;
  detail?: string;
}

/** Refresh this long before actual expiry, so a token cannot lapse mid-request. */
const SKEW_MS = 60_000;

let cached: JamIdentity | null = null;
let inFlight: Promise<JamIdentity | null> | null = null;

/** Drops the cached session — call on sign-out, or after a 401 from the data project. */
export function invalidateJamBridge(): void {
  cached = null;
}

/** The `sub` claim of a JWT, or null when it cannot be read. */
export function jwtSubject(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = JSON.parse(new TextDecoder().decode(bytes)) as { sub?: unknown };
    return typeof json.sub === 'string' && json.sub.trim() ? json.sub : null;
  } catch {
    return null;
  }
}

function fresh(): JamIdentity | null {
  if (!cached) return null;
  return Date.now() + SKEW_MS < cached.expiresAtMs ? cached : null;
}

/**
 * A valid data-project session, or null when Jam is unavailable (not signed
 * in, bridge unreachable or refused, or an incomplete answer). Null is not
 * fatal: Jam reports itself unavailable and the rest of the app keeps working.
 */
export function jamIdentity(): Promise<JamIdentity | null> {
  const ready = fresh();
  if (ready) return Promise.resolve(ready);
  // One exchange at a time: two callers asking at once must not both create users.
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const idToken = getAnxhoraSession()?.accessToken;
      if (!idToken || !idToken.trim()) return null;
      let response: Response;
      try {
        response = await fetch(JAM_BRIDGE_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
        });
      } catch (error) {
        console.warn('[jam] bridge unreachable', error);
        return null;
      }
      const body = await response.text();
      if (!response.ok) {
        console.warn(`[jam] bridge refused (HTTP ${response.status}): ${body.slice(0, 300)}`);
        return null;
      }
      let parsed: SessionResponse;
      try {
        parsed = JSON.parse(body) as SessionResponse;
      } catch {
        console.warn('[jam] bridge returned an unparseable body');
        return null;
      }
      const dataUrl = parsed.data_url?.trim();
      const dataAnonKey = parsed.data_anon_key?.trim();
      const accessToken = parsed.access_token?.trim();
      if (!dataUrl || !dataAnonKey || !accessToken) {
        console.warn(`[jam] bridge response incomplete: error=${parsed.error} detail=${parsed.detail}`);
        return null;
      }
      const ttlMs = (typeof parsed.expires_in === 'number' && parsed.expires_in > 0 ? parsed.expires_in : 3600) * 1000;
      const identity: JamIdentity = {
        dataUrl,
        dataAnonKey,
        accessToken,
        userId: jwtSubject(accessToken) ?? parsed.user_id ?? '',
        expiresAtMs: Date.now() + ttlMs,
      };
      cached = identity;
      return identity;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
