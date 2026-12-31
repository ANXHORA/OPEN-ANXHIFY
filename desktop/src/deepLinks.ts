/**
 * Links the desktop app turns into a route of its own player — the counterpart
 * of app/src/anxhora/nativeShell.ts (deepLinkTarget) for the Electron shell.
 *
 *   anxhify://auth/callback?access_token=…      → /anxhora-auth?access_token=…   (ANXHORA ID sign-in)
 *   anxhify://party/<CODE>?server=…             → /invite/<CODE>?server=…          (Listen Together invite)
 *   anxhify://jam/<CODE>                        → /jam/<CODE>                      (Jam room)
 *   https://anxhify.anxhora.shop/jam/<CODE>     → /jam/<CODE>
 *   https://anxhify.anxhora.shop/invite/<CODE>  → /invite/<CODE>[?server=…]
 *   https://anxhify.anxhora.shop/<CODE>         → /jam/<CODE>                      (bare Jam invite code)
 *
 * Anything else is not ours: a link opened from the page that lands here goes
 * to the system browser as before.
 */

const SITE_HOSTS = new Set(['anxhify.anxhora.shop', 'www.anxhify.anxhora.shop', 'open.anxhify.anxhora.shop']);

/** A Jam room code: 6–8 characters of A-Z and 0-9 (app/src/jam/protocol.ts). */
const JAM_CODE = /^[A-Z0-9]{6,8}$/;

/** A Listen Together invite code: exactly six letters or digits (app/src/party/invite.ts). */
const PARTY_CODE = /^[A-Za-z0-9]{6}$/;

function jamPath(code: string): string | null {
  const upper = code.trim().toUpperCase();
  return JAM_CODE.test(upper) ? `/jam/${upper}` : null;
}

export function deepLinkTarget(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (scheme === 'anxhify') {
    const host = url.hostname.toLowerCase();
    if (host === 'auth') {
      const query = url.search.replace(/^\?/, '');
      if (url.pathname.replace(/\/+$/, '') !== '/callback' || !query) return null;
      return `/anxhora-auth?${query}`;
    }
    if (host === 'party') {
      const code = url.pathname.replace(/^\/+|\/+$/g, '');
      if (!PARTY_CODE.test(code)) return null;
      const server = url.searchParams.get('server');
      return `/invite/${encodeURIComponent(code.toUpperCase())}${server ? `?${new URLSearchParams({ server }).toString()}` : ''}`;
    }
    if (host === 'jam') {
      const code = url.pathname.replace(/^\/+|\/+$/g, '');
      return jamPath(code);
    }
    return null;
  }
  if ((scheme === 'https' || scheme === 'http') && SITE_HOSTS.has(url.hostname.toLowerCase())) {
    const parts = url.pathname.split('/').filter(Boolean);
    const query = url.search;
    if (parts.length === 2 && parts[0] === 'jam') return jamPath(decodeURIComponent(parts[1]!));
    if (parts.length === 2 && parts[0] === 'invite' && PARTY_CODE.test(parts[1]!)) {
      return `/invite/${parts[1]!.toUpperCase()}${query}`;
    }
    // A bare Jam invite code carries a digit, so an ordinary page (/download, /privacy) is not one.
    if (parts.length === 1 && /\d/.test(parts[0]!) && JAM_CODE.test(parts[0]!.toUpperCase())) {
      return `/jam/${parts[0]!.toUpperCase()}`;
    }
    return null;
  }
  return null;
}
