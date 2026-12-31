/**
 * ANXHIFY Jam: the ANXHORA ID token → data-project session exchange, asked from
 * the main process.
 *
 * The renderer (app://anxhify) could not do this exchange itself: the API
 * (api.anxhora.shop) answers its cross-origin POSTs without
 * Access-Control-Allow-Origin, so a fetch from the page is refused before Jam
 * can read the answer — Jam then reported "Sign in to ANXHORA ID" even when
 * signed in, and no room could be created or joined. A request made here has no
 * Origin header at all (the same footing as the Android app), so the exchange
 * works exactly as the bridge documents.
 *
 * Only the one endpoint is reachable, at a fixed URL: the page passes its
 * ANXHORA ID token, never an address.
 */

const JAM_BRIDGE_URL = 'https://api.anxhora.shop/v1/jam/session';

/** What the page gets back (app/src/jam/bridge.ts JamSessionBridgeResult). */
export type JamSessionResult = { status: number; body: unknown; serverNowMs: number } | { network: string };

export async function jamSession(token: unknown): Promise<JamSessionResult> {
  if (typeof token !== 'string' || !token.trim() || token.length > 8192) return { network: 'forbidden' };
  try {
    const res = await fetch(JAM_BRIDGE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/json' },
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { error: text.slice(0, 200) };
    }
    // The data server's own clock at the moment of the exchange, for Jam's clock offset.
    const date = Date.parse(res.headers.get('date') ?? '');
    return { status: res.status, body: parsed, serverNowMs: Number.isFinite(date) ? date : Date.now() };
  } catch (error) {
    return { network: error instanceof Error ? error.message : 'Network request failed' };
  }
}
