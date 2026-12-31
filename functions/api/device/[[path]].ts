/**
 * The web player's side door to ANXHORA ID's device sign-in (QR).
 *
 * id.anxhora.shop's /api/device/* allows a fixed list of browser origins, and
 * open.anxhify.anxhora.shop is not on it (anxhora-web lib/device/cors.ts), so a
 * page here cannot read the answers to its own POSTs. This function is on the
 * page's own origin: it forwards the request from the edge, where there is no
 * Origin header at all — the same footing the TV app is on — and hands the
 * answer back as same-origin JSON.
 *
 * Only the two device endpoints are forwarded, and only as POST: this is not a
 * general proxy. Nothing is stored or logged here; the device code lives in the
 * browser (app/src/anxhora/device.ts).
 *
 * Deployed with the site by Cloudflare Pages (`functions/` beside wrangler.toml).
 */

const DEVICE_API = 'https://id.anxhora.shop/api/device';
const ALLOWED = new Set(['start', 'poll']);

interface PagesContext {
  request: Request;
  params: Record<string, string | string[]>;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const onRequestPost = async (context: PagesContext): Promise<Response> => {
  const raw = context.params.path;
  const action = Array.isArray(raw) ? raw.join('/') : (raw ?? '');
  if (!ALLOWED.has(action)) return json({ error: 'not_found' }, 404);

  const body = await context.request.text();
  let upstream: Response;
  try {
    upstream = await fetch(`${DEVICE_API}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body || '{}',
    });
  } catch {
    return json({ error: 'upstream_unreachable' }, 502);
  }
  const text = await upstream.text();
  return new Response(text || '{}', {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};

export const onRequest = async (context: PagesContext): Promise<Response> => {
  return json({ error: 'method_not_allowed' }, 405);
};
