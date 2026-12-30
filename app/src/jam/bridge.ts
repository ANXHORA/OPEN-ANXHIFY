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
 *
 * The cache is keyed by the ANXHORA ID token it was exchanged for: a different
 * user (or a refreshed ID token) never gets the previous account's session,
 * and invalidateJamBridge() drops both the cached session and any exchange in
 * flight (a generation counter stops the stale answer from being cached).
 */
import { getAnxhoraSession } from '@/anxhora/session';
import { JAM_BRIDGE_URL } from './config';

export interface JamIdentity {
  dataUrl: string;
  dataAnonKey: string;
  accessToken: string;
  userId: string;
  expiresAtMs: number;
  /** The data server's own clock at the moment of the exchange (Date header), for the Jam clock offset. */
  serverNowMs: number;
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
/** The ANXHORA ID token [cached] was exchanged for. */
let cachedForToken: string | null = null;
let inFlight: Promise<JamIdentity | null> | null = null;
let inFlightToken: string | null = null;
/** Bumped by invalidateJamBridge(); an exchange from an older generation is discarded. */
let generation = 0;

/**
 * Drops the cached session and any exchange in flight — call on sign-out, when
 * the ANXHORA token changes, or after a 401 / expired JWT from the data project.
 */
export function invalidateJamBridge(): void {
  generation++;
  cached = null;
  cachedForToken = null;
  inFlight = null;
  inFlightToken = null;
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

/** The token's own expiry (seconds → ms), or null when the claim is absent. */
export function jwtExpiryMs(jwt: string): number | null {
  try {
    const part = jwt.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)))) as { exp?: unknown };
    return typeof json.exp === 'number' && Number.isFinite(json.exp) ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

function fresh(token: string): JamIdentity | null {
  if (!cached || cachedForToken !== token) return null;
  return Date.now() + SKEW_MS < cached.expiresAtMs ? cached : null;
}

/** The session cached for the current ANXHORA ID token, without asking the bridge — null when none or expired. */
export function peekJamIdentity(): JamIdentity | null {
  const token = getAnxhoraSession()?.accessToken;
  return token ? fresh(token) : null;
}

/**
 * A valid data-project session, or null when Jam is unavailable (not signed
 * in, bridge unreachable or refused, or an incomplete answer). Null is not
 * fatal: Jam reports itself unavailable and the rest of the app keeps working.
 */
export function jamIdentity(): Promise<JamIdentity | null> {
  const idToken = getAnxhoraSession()?.accessToken;
  if (!idToken || !idToken.trim()) return Promise.resolve(null);
  const ready = fresh(idToken);
  if (ready) return Promise.resolve(ready);
  // One exchange at a time per ID token: two callers asking at once must not both create users.
  if (inFlight && inFlightToken === idToken) return inFlight;
  const startedIn = generation;
  const request = (async (): Promise<JamIdentity | null> => {
    try {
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
      if (startedIn !== generation) return null;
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
      const jwtExp = jwtExpiryMs(accessToken);
      const headerDate = Date.parse(response.headers.get('Date') ?? '');
      const identity: JamIdentity = {
        dataUrl,
        dataAnonKey,
        accessToken,
        userId: jwtSubject(accessToken) ?? parsed.user_id ?? '',
        expiresAtMs: Math.min(Date.now() + ttlMs, jwtExp ?? Number.POSITIVE_INFINITY),
        serverNowMs: Number.isFinite(headerDate) ? headerDate : Date.now(),
      };
      // Signed out or invalidated while the exchange was in flight: let it go.
      if (startedIn !== generation || getAnxhoraSession()?.accessToken !== idToken) return null;
      cached = identity;
      cachedForToken = idToken;
      return identity;
    } finally {
      if (inFlightToken === idToken && generation === startedIn) {
        inFlight = null;
        inFlightToken = null;
      }
    }
  })();
  inFlight = request;
  inFlightToken = idToken;
  return request;
}
