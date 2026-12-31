/**
 * The web player's side door to ANXHIFY Jam's session exchange.
 *
 * api.anxhora.shop/v1/jam/session answers cross-origin POSTs with no CORS
 * headers at all — no Access-Control-Allow-Origin on the answer, none on the
 * preflight — so a page on open.anxhify.anxhora.shop (or any browser) cannot
 * read the reply to its own POST. This function is on the page's own origin:
 * it forwards the request from the edge, where there is no Origin header, and
 * hands the answer back as same-origin JSON. The ANXHORA ID token the page
 * sends in Authorization is passed through untouched; nothing is stored or
 * logged here.
 *
 * Only the one endpoint is forwarded, and only as POST: this is not a general
 * proxy. The Jam data project itself (Supabase REST and Realtime) sends
 * `Access-Control-Allow-Origin: *` and is called by the page directly.
 *
 * Deployed with the site by Cloudflare Pages (`functions/` beside wrangler.toml);
 * api/jam/session.ts is the same door for the Vercel deployment.
 */

const JAM_BRIDGE_URL = 'https://api.anxhora.shop/v1/jam/session';

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const onRequestPost = async (context: { request: Request }): Promise<Response> => {
  const token = context.request.headers.get('authorization');
  if (!token || !/^Bearer\s+\S+/i.test(token)) return json({ error: 'missing_token' }, 401);

  let upstream: Response;
  try {
    upstream = await fetch(JAM_BRIDGE_URL, {
      method: 'POST',
      headers: { Authorization: token, Accept: 'application/json' },
    });
  } catch {
    return json({ error: 'upstream_unreachable' }, 502);
  }
  const text = await upstream.text();
  const serverTime = upstream.headers.get('date');
  const serverMs = Date.parse(serverTime ?? '');
  return new Response(text || '{}', {
    status: upstream.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      // The data server's own clock at the moment of the exchange, for Jam's clock offset.
      'X-Jam-Server-Time': String(Number.isFinite(serverMs) ? serverMs : Date.now()),
    },
  });
};

export const onRequest = async (): Promise<Response> => json({ error: 'method_not_allowed' }, 405);
