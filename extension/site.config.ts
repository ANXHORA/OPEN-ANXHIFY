/** The web player's production origin. */
export const PRODUCTION_ORIGIN = 'https://anxhify.anxhora.shop';

/** The web player is served under /web on this host. */
const WEB_PLAYER_ORIGIN = 'https://web.anxhify.anxhora.shop';

/** OPEN ANXHIFY - the web player's own host (Vercel project, root base). */
const OPEN_PLAYER_ORIGIN = 'https://open.anxhify.anxhora.shop';

/** The same site at its Cloudflare Pages address (the production branch's deploy). */
const PAGES_ORIGIN = 'https://anxhify-8bw.pages.dev';

/** The Vite dev server (app/vite.config.ts pins the port). */
const DEV_ORIGIN = 'http://localhost:5173';

/**
 * The web app origins this extension serves. Every message is checked against
 * this list, and it becomes externally_connectable (Chromium), the relay's
 * content-script matches (Firefox) and the DNR rules' initiatorDomains.
 *
 * anxhify.anxhora.shop and its pages.dev address always, and the dev server too except in a store build
 * (ANXHIFY_STORE_BUILD=1), so a published extension never answers a page on
 * localhost. ANXHIFY_SITE_ORIGINS (comma-separated) replaces the list. The
 * first origin is the one the popup and homepage_url link to.
 */
export const SITE_ORIGINS: string[] = (
  process.env.ANXHIFY_SITE_ORIGINS ??
  [OPEN_PLAYER_ORIGIN, PRODUCTION_ORIGIN, WEB_PLAYER_ORIGIN, PAGES_ORIGIN, ...(process.env.ANXHIFY_STORE_BUILD === '1' ? [] : [DEV_ORIGIN])].join(',')
)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

/**
 * Match patterns can't carry a port, so `http://localhost:5173` becomes
 * `http://localhost/*`. The exact origin, port included, is still enforced at
 * runtime against SITE_ORIGINS.
 */
export function matchPatternsFor(origins: string[]): string[] {
  return [...new Set(origins.map((o) => {
    const url = new URL(o);
    return `${url.protocol}//${url.hostname}/*`;
  }))];
}
