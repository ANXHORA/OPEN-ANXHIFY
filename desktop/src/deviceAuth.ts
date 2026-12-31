/**
 * ANXHORA ID device sign-in (QR), asked from the main process.
 *
 * The renderer (app://anxhify) could not call id.anxhora.shop itself: the auth
 * site's CORS allow-list names neither that origin nor the site's own, so a
 * browser fetch there is refused before the page can read the answer. A request
 * made here has no Origin header at all - the same footing the TV app is on -
 * so the protocol works exactly as documented.
 *
 * Only the two device endpoints are reachable, with fixed URLs: the page passes
 * a payload, never an address.
 */

const DEVICE_API = 'https://id.anxhora.shop/api/device';

/** What the page gets back (app/src/anxhora/device.ts DeviceHttpResult). */
export type DeviceHttpResult = { status: number; body: unknown } | { network: string };

async function post(action: 'start' | 'poll', payload: unknown): Promise<DeviceHttpResult> {
  const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? JSON.stringify(payload) : '{}';
  try {
    const res = await fetch(`${DEVICE_API}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { error: text.slice(0, 120) };
    }
    return { status: res.status, body: parsed };
  } catch (error) {
    return { network: error instanceof Error ? error.message : 'Network request failed' };
  }
}

export function deviceStart(payload: unknown): Promise<DeviceHttpResult> {
  return post('start', payload);
}

export function devicePoll(payload: unknown): Promise<DeviceHttpResult> {
  return post('poll', payload);
}
