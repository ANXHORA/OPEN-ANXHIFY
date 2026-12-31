/**
 * The same door as functions/api/jam/session.ts (Cloudflare Pages), for the
 * Vercel deployment of the web player (open.anxhify.anxhora.shop).
 *
 * api.anxhora.shop/v1/jam/session sends no CORS headers, so the page cannot
 * read a cross-origin answer to its own POST. This function sits on the page's
 * own origin, forwards the ANXHORA ID token in Authorization server-side (no
 * Origin header there) and returns the bridge's JSON unchanged. Only the one
 * endpoint, only POST; nothing is stored or logged.
 */

const JAM_BRIDGE_URL = 'https://api.anxhora.shop/v1/jam/session';

interface VercelRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelResponse {
  status(code: number): VercelResponse;
  setHeader(name: string, value: string): void;
  send(body: string): void;
}

function header(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).send(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }
  const token = header(req.headers.authorization) ?? header(req.headers.Authorization);
  if (!token || !/^Bearer\s+\S+/i.test(token)) {
    res.status(401).send(JSON.stringify({ error: 'missing_token' }));
    return;
  }
  let upstream: Response;
  try {
    upstream = await fetch(JAM_BRIDGE_URL, { method: 'POST', headers: { Authorization: token, Accept: 'application/json' } });
  } catch {
    res.status(502).send(JSON.stringify({ error: 'upstream_unreachable' }));
    return;
  }
  const text = await upstream.text();
  const serverMs = Date.parse(upstream.headers.get('date') ?? '');
  // The data server's own clock at the moment of the exchange, for Jam's clock offset.
  res.setHeader('X-Jam-Server-Time', String(Number.isFinite(serverMs) ? serverMs : Date.now()));
  res.setHeader('Content-Type', 'application/json');
  res.status(upstream.status).send(text || '{}');
}
