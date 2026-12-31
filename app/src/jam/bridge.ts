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
import { JAM_BRIDGE_URL, JAM_DATA_KEY, JAM_DATA_URL } from './config';

/**
 * In the Electron desktop shell the exchange is made by the main process
 * (desktop/src/jamBridge.ts, through preload's `anxhifyDesktop.anxhoraJam`):
 * api.anxhora.shop answers cross-origin POSTs with no CORS headers, so a fetch
 * from app://anxhify is refused before the page can read the answer — Jam then
 * behaved as if no ANXHORA ID were signed in and no room could be created or
 * joined. The main process has no Origin header at all, as on Android.
 */
export type JamSessionBridgeResult = { status: number; body: unknown; serverNowMs: number } | { network: string };

interface JamSessionBridge {
  session(token: string): Promise<JamSessionBridgeResult>;
}

function desktopJamBridge(): JamSessionBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as { anxhifyDesktop?: { anxhoraJam?: JamSessionBridge } }).anxhifyDesktop;
  return api?.anxhoraJam ?? null;
}

/** One exchange's answer, from whichever transport this shell uses. */
type Exchange = { ok: true; status: number; body: string; dateMs: number } | { ok: false; network: string };

async function postSession(idToken: string): Promise<Exchange> {
  const viaDesktop = desktopJamBridge();
  if (viaDesktop) {
    try {
      const result = await viaDesktop.session(idToken);
      if ('network' in result) return { ok: false, network: result.network };
      return {
        ok: true,
        status: result.status,
        body: typeof result.body === 'string' ? result.body : JSON.stringify(result.body ?? {}),
        dateMs: result.serverNowMs,
      };
    } catch (error) {
      return { ok: false, network: error instanceof Error ? error.message : String(error) };
    }
  }
  // A browser asks its own origin (functions/api/jam/session.ts on Cloudflare Pages, api/jam/session.ts
  // on Vercel, Vite's proxy in development): the API sends no CORS headers, so the page can never read
  // a direct cross-origin answer. The proxy forwards the Authorization header server-side.
  try {
    const response = await fetch(JAM_PROXY_PATH, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
    });
    // No proxy on this origin (the iPhone shell's capacitor://, a static preview): ask the API directly.
    if (response.status === 404 || response.status === 405) return postDirect(idToken);
    const body = await response.text();
    const date = Date.parse(response.headers.get('Date') ?? '');
    const proxied = Number(response.headers.get('X-Jam-Server-Time'));
    const dateMs = Number.isFinite(proxied) && proxied > 0 ? proxied : Number.isFinite(date) ? date : Date.now();
    return { ok: true, status: response.status, body, dateMs };
  } catch (error) {
    return { ok: false, network: error instanceof Error ? error.message : String(error) };
  }
}

/** The direct POST, for shells with no same-origin proxy in front of them. */
async function postDirect(idToken: string): Promise<Exchange> {
  try {
    const response = await fetch(JAM_BRIDGE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, Accept: 'application/json' },
    });
    const body = await response.text();
    const date = Date.parse(response.headers.get('Date') ?? '');
    return { ok: true, status: response.status, body, dateMs: Number.isFinite(date) ? date : Date.now() };
  } catch (error) {
    return { ok: false, network: error instanceof Error ? error.message : String(error) };
  }
}

/** The web player's same-origin door to the bridge. */
const JAM_PROXY_PATH = '/api/jam/session';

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
  guestCached = null;
}

// ---- Guest Jam: the Jam data project's anonymous user -------------------------------

const GUEST_KEY = 'anxhify:jam-guest';

interface GuestTokens {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
}

let guestCached: JamIdentity | null = null;
let guestInFlight: Promise<GuestTokens | null> | null = null;

function readGuest(): GuestTokens | null {
  try {
    const raw = localStorage.getItem(GUEST_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<GuestTokens>;
    if (typeof saved.accessToken !== 'string' || !saved.accessToken) return null;
    return {
      accessToken: saved.accessToken,
      refreshToken: typeof saved.refreshToken === 'string' ? saved.refreshToken : '',
      expiresAtMs: typeof saved.expiresAtMs === 'number' ? saved.expiresAtMs : 0,
    };
  } catch {
    return null;
  }
}

function saveGuest(tokens: GuestTokens): void {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(tokens));
  } catch {
    /* private mode: the guest session lives for this page only */
  }
}

function guestFresh(tokens: GuestTokens): boolean {
  return Date.now() + SKEW_MS < tokens.expiresAtMs;
}

function toGuestTokens(body: unknown, fallbackRefresh: string): GuestTokens | null {
  const parsed = (body ?? {}) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; expires_at?: unknown };
  const accessToken = typeof parsed.access_token === 'string' ? parsed.access_token.trim() : '';
  if (!accessToken) return null;
  const ttlMs = (typeof parsed.expires_in === 'number' && parsed.expires_in > 0 ? parsed.expires_in : 3600) * 1000;
  const expiresAtMs = typeof parsed.expires_at === 'number' ? parsed.expires_at * 1000 : Date.now() + ttlMs;
  return {
    accessToken,
    refreshToken: typeof parsed.refresh_token === 'string' && parsed.refresh_token ? parsed.refresh_token : fallbackRefresh,
    expiresAtMs,
  };
}

/**
 * The guest's data-project session. The Jam project has anonymous users enabled
 * and GoTrue creates one on POST /auth/v1/signup with no credentials (the same
 * call Android 3.3.5's guest Jam makes; `grant_type=anonymous` is not a grant
 * this project accepts). Kept in localStorage and refreshed like any session.
 */
async function guestTokens(): Promise<GuestTokens | null> {
  const stored = readGuest();
  if (stored && guestFresh(stored)) return stored;
  if (guestInFlight) return guestInFlight;
  guestInFlight = (async (): Promise<GuestTokens | null> => {
    try {
      if (stored?.refreshToken) {
        try {
          const response = await fetch(`${JAM_DATA_URL}/auth/v1/token?grant_type=refresh_token`, {
            method: 'POST',
            headers: { apikey: JAM_DATA_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: stored.refreshToken }),
          });
          if (response.ok) {
            const next = toGuestTokens(await response.json().catch(() => null), stored.refreshToken);
            if (next) {
              saveGuest(next);
              return next;
            }
          }
        } catch {
          /* the stored guest is gone: a new anonymous user takes its place */
        }
      }
      const response = await fetch(`${JAM_DATA_URL}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: JAM_DATA_KEY, 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) {
        console.warn(`[jam] guest sign-in refused (HTTP ${response.status})`);
        return null;
      }
      const next = toGuestTokens(await response.json().catch(() => null), '');
      if (!next) {
        console.warn('[jam] guest sign-in returned no session');
        return null;
      }
      saveGuest(next);
      return next;
    } catch (error) {
      console.warn('[jam] guest sign-in unreachable', error);
      return null;
    } finally {
      guestInFlight = null;
    }
  })();
  return guestInFlight;
}

/** Jam without an ANXHORA ID: the anonymous data-project user, as on Android. */
async function guestIdentity(): Promise<JamIdentity | null> {
  const tokens = await guestTokens();
  if (!tokens) return null;
  if (guestCached && guestCached.accessToken === tokens.accessToken) return guestCached;
  const identity: JamIdentity = {
    dataUrl: JAM_DATA_URL,
    dataAnonKey: JAM_DATA_KEY,
    accessToken: tokens.accessToken,
    userId: jwtSubject(tokens.accessToken) ?? '',
    expiresAtMs: Math.min(tokens.expiresAtMs, jwtExpiryMs(tokens.accessToken) ?? Number.POSITIVE_INFINITY),
    serverNowMs: Date.now(),
  };
  if (!identity.userId) return null;
  guestCached = identity;
  return identity;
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

/** The session cached for the current ANXHORA ID token (or the guest), without asking the bridge — null when none or expired. */
export function peekJamIdentity(): JamIdentity | null {
  const token = getAnxhoraSession()?.accessToken;
  if (token) return fresh(token);
  const guest = readGuest();
  return guest && guestFresh(guest) && guestCached?.accessToken === guest.accessToken ? guestCached : null;
}

/**
 * A valid data-project session, or null when Jam is unavailable (not signed
 * in, bridge unreachable or refused, or an incomplete answer). Null is not
 * fatal: Jam reports itself unavailable and the rest of the app keeps working.
 */
export function jamIdentity(): Promise<JamIdentity | null> {
  const idToken = getAnxhoraSession()?.accessToken;
  // No ANXHORA ID signed in: Jam as a guest, the way Android 3.3.5 does.
  if (!idToken || !idToken.trim()) return guestIdentity();
  const ready = fresh(idToken);
  if (ready) return Promise.resolve(ready);
  // One exchange at a time per ID token: two callers asking at once must not both create users.
  if (inFlight && inFlightToken === idToken) return inFlight;
  const startedIn = generation;
  const request = (async (): Promise<JamIdentity | null> => {
    try {
      const exchange = await postSession(idToken);
      if (startedIn !== generation) return null;
      if (!exchange.ok) {
        console.warn('[jam] bridge unreachable', exchange.network);
        return null;
      }
      const body = exchange.body;
      if (exchange.status < 200 || exchange.status >= 300) {
        console.warn(`[jam] bridge refused (HTTP ${exchange.status}): ${body.slice(0, 300)}`);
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
      const headerDate = exchange.dateMs;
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
