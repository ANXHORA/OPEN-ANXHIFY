// ANXHORA ID device sign-in (QR): the PC shows a code, the phone approves it.
//
// Same protocol the TV uses (anxhora-web, apps/auth-site/app/api/device):
//
//   POST https://id.anxhora.shop/api/device/start
//        {"deviceName","platform","purpose":"signin"}
//     -> 200 { device_code, user_code, verification_uri, verification_uri_complete, expires_in, interval }
//   POST https://id.anxhora.shop/api/device/poll {"device_code"}
//     -> 400 authorization_pending (+ interval) | 429 slow_down (+ interval)
//        403 access_denied | 410 expired_token | 409 already_consumed
//        200 { access_token, refresh_token, expires_in, token_type }
//
// Where the calls go:
//   * The desktop app (app://anxhify) has no CORS exemption, and the auth site's
//     allow-list names neither it nor open.anxhify.anxhora.shop. Its requests
//     therefore go through the Electron main process (desktop/src/deviceAuth.ts,
//     window.anxhifyDesktop.anxhoraDevice), which has no browser origin at all.
//   * The web player calls its own origin's /api/device/* - a small proxy
//     (functions/api/device/[[path]].ts, vite's dev proxy) that forwards to
//     id.anxhora.shop server-side, where no Origin header is involved.
//   * Origins the auth site does allow (id.anxhora.shop, anxhify.anxhora.shop,
//     and http://localhost during development) are called directly.

export const ANXHORA_ID_ORIGIN = 'https://id.anxhora.shop';
export const DEVICE_API_URL = `${ANXHORA_ID_ORIGIN}/api/device`;

/** Origins the auth site's CORS allow-list accepts (anxhora-web lib/device/cors.ts). */
const DIRECT_ORIGINS = new Set(['https://id.anxhora.shop', 'https://anxhify.anxhora.shop']);

/** How often to poll when the server does not say. */
export const DEFAULT_POLL_INTERVAL_SEC = 5;

export interface DeviceStartInfo {
  deviceCode: string;
  /** The XXXX-XXXX code shown on screen under the QR. */
  userCode: string;
  verificationUri: string;
  /** What the QR encodes: the approval page with the code already filled in. */
  verificationUriComplete: string;
  expiresIn: number;
  /** Seconds between polls. */
  interval: number;
}

export interface DeviceTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
}

export type DeviceStartResult =
  | { state: 'started'; info: DeviceStartInfo }
  | { state: 'network'; message: string }
  | { state: 'error'; status: number; code: string | null; message: string };

export type DevicePollResult =
  | { state: 'pending'; interval: number }
  | { state: 'slow_down'; interval: number }
  | { state: 'approved'; tokens: DeviceTokens }
  | { state: 'denied' }
  | { state: 'expired' }
  | { state: 'consumed' }
  | { state: 'network'; message: string }
  | { state: 'error'; status: number; code: string | null; message: string };

/** What the Electron main process returns (desktop/src/deviceAuth.ts). */
export type DeviceHttpResult = { status: number; body: unknown } | { network: string };

export interface AnxhoraDeviceBridge {
  start(payload: Record<string, unknown>): Promise<DeviceHttpResult>;
  poll(payload: Record<string, unknown>): Promise<DeviceHttpResult>;
}

function bridge(): AnxhoraDeviceBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as { anxhifyDesktop?: { anxhoraDevice?: AnxhoraDeviceBridge } }).anxhifyDesktop;
  return api?.anxhoraDevice ?? null;
}

/** The endpoint to POST to, given where this page is running. */
export function deviceEndpoint(action: 'start' | 'poll'): string {
  if (typeof window === 'undefined') return `/api/device/${action}`;
  const origin = window.location.origin;
  const local = window.location.protocol === 'http:' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (DIRECT_ORIGINS.has(origin) || local) return `${DEVICE_API_URL}/${action}`;
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return `${base}/api/device/${action}`;
}

function networkMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Network request failed';
}

async function post(action: 'start' | 'poll', payload: Record<string, unknown>, signal?: AbortSignal): Promise<DeviceHttpResult> {
  const viaDesktop = bridge();
  if (viaDesktop) {
    try {
      return action === 'start' ? await viaDesktop.start(payload) : await viaDesktop.poll(payload);
    } catch (error) {
      return { network: networkMessage(error) };
    }
  }
  try {
    const res = await fetch(deviceEndpoint(action), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // A proxy or an HTML error page: keep the status, report the raw text.
      body = text ? { error: text.slice(0, 120) } : null;
    }
    return { status: res.status, body };
  } catch (error) {
    return { network: networkMessage(error) };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function codeOf(body: unknown): string | null {
  const error = asRecord(body).error;
  return typeof error === 'string' ? error : null;
}

function intervalOf(body: unknown, fallback: number): number {
  const raw = asRecord(body).interval;
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function describe(status: number, code: string | null): string {
  if (status === 429) return 'Too many sign-in requests. Wait a moment and try again.';
  if (status >= 500) return `ANXHORA ID is having trouble (${status}). Try again in a moment.`;
  return code ? `ANXHORA ID refused the request (${code}).` : `ANXHORA ID answered ${status}.`;
}

/** The device this sign-in comes from, shown to whoever approves it on the phone. */
export function deviceIdentity(): { deviceName: string; platform: string } {
  const desktopShell = typeof window !== 'undefined' && window.location.protocol === 'app:';
  return desktopShell
    ? { deviceName: 'ANXHIFY for PC', platform: 'Electron desktop' }
    : { deviceName: 'ANXHIFY Web', platform: 'Web browser' };
}

/**
 * Step 1: ask for a code pair. Nothing is granted here — the phone has to approve it.
 */
export async function startDeviceSignIn(options: { signal?: AbortSignal } = {}): Promise<DeviceStartResult> {
  const identity = deviceIdentity();
  const response = await post(
    'start',
    { deviceName: identity.deviceName, platform: identity.platform, purpose: 'signin' },
    options.signal,
  );
  if ('network' in response) return { state: 'network', message: response.network };

  const body = asRecord(response.body);
  if (response.status !== 200) {
    return { state: 'error', status: response.status, code: codeOf(response.body), message: describe(response.status, codeOf(response.body)) };
  }
  const deviceCode = typeof body.device_code === 'string' ? body.device_code : '';
  const userCode = typeof body.user_code === 'string' ? body.user_code : '';
  if (!deviceCode || !userCode) {
    return { state: 'error', status: response.status, code: 'malformed_response', message: 'ANXHORA ID sent an incomplete code.' };
  }
  const verificationUri = typeof body.verification_uri === 'string' ? body.verification_uri : `${ANXHORA_ID_ORIGIN}/mytv`;
  const verificationUriComplete =
    typeof body.verification_uri_complete === 'string'
      ? body.verification_uri_complete
      : `${verificationUri}?code=${encodeURIComponent(userCode)}`;
  const expiresIn = Number(body.expires_in);
  return {
    state: 'started',
    info: {
      deviceCode,
      userCode,
      verificationUri,
      verificationUriComplete,
      expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 600,
      interval: intervalOf(response.body, DEFAULT_POLL_INTERVAL_SEC),
    },
  };
}

/**
 * Step 2: ask whether the phone has approved yet. Safe to call on the returned interval;
 * asking too fast answers `slow_down` with a longer interval rather than an error.
 */
export async function pollDeviceSignIn(deviceCode: string, options: { signal?: AbortSignal } = {}): Promise<DevicePollResult> {
  const response = await post('poll', { device_code: deviceCode }, options.signal);
  if ('network' in response) return { state: 'network', message: response.network };

  const { status } = response;
  const body = asRecord(response.body);
  const code = codeOf(response.body);

  if (status === 200) {
    const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
    if (!accessToken) {
      return { state: 'error', status, code: 'malformed_response', message: 'ANXHORA ID approved the sign-in without a session.' };
    }
    const expiresIn = Number(body.expires_in);
    return {
      state: 'approved',
      tokens: {
        accessToken,
        refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : '',
        expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
        tokenType: typeof body.token_type === 'string' ? body.token_type : 'bearer',
      },
    };
  }

  if (status === 400 && code === 'authorization_pending') {
    return { state: 'pending', interval: intervalOf(response.body, DEFAULT_POLL_INTERVAL_SEC) };
  }
  if (status === 429 || code === 'slow_down') {
    return { state: 'slow_down', interval: intervalOf(response.body, DEFAULT_POLL_INTERVAL_SEC * 2) };
  }
  if (status === 403) return { state: 'denied' };
  if (status === 410) return { state: 'expired' };
  if (status === 409) return { state: 'consumed' };

  return { state: 'error', status, code, message: describe(status, code) };
}
