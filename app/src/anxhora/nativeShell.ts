// The native (iPhone/iPad) shell: the same web player, wrapped by Capacitor
// (app/ios). This is the counterpart of the Electron shell's deep-link code in
// desktop/src/main.ts: the OS hands anxhify:// (and universal links) to the app,
// Capacitor's App plugin emits `appUrlOpen`, and this module turns the URL back
// into a route of the player.
import { Capacitor } from '@capacitor/core';

/** ANXHORA ID returns to this on the Android app, the desktop app and here. */
export const NATIVE_AUTH_CALLBACK = 'anxhify://auth/callback';

const SITE_HOST = 'anxhify.anxhora.shop';

/** True inside the Capacitor shell (iOS today). False in a browser and in Electron. */
export function isNativeShell(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * The player route a deep link asks for, or null if it is not one we handle.
 *
 *   anxhify://auth/callback?access_token=…  → /anxhora-auth?access_token=…   (ANXHORA ID sign-in)
 *   anxhify://party/<CODE>                  → /jam/<CODE>                    (old party link; Jam now)
 *   https://anxhify.anxhora.shop/invite/<CODE>, /party/<CODE> → /jam/<CODE>
 *   https://anxhify.anxhora.shop/jam/<CODE>, /<CODE>           → the same path
 */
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
      // The old Listen Together party is Jam now; there is one server, so ?server= is dropped.
      const code = url.pathname.replace(/^\/+|\/+$/g, '');
      return code ? `/jam/${encodeURIComponent(code)}` : null;
    }
    return null;
  }
  // Universal links (Associated Domains: applinks:anxhify.anxhora.shop). Every
  // path is a route of this app - /invite/<CODE>, /jam/<CODE>, /<CODE>.
  if ((scheme === 'https' || scheme === 'http') && url.hostname.toLowerCase() === SITE_HOST) {
    // The old party's invite paths are Jam rooms: /invite/<CODE> and /party/<CODE> → /jam/<CODE>.
    const legacy = url.pathname.match(/^\/(?:invite|party)\/([A-Za-z0-9]{6})\/?$/);
    if (legacy) return `/jam/${legacy[1]!.toUpperCase()}`;
    return `${url.pathname}${url.search}${url.hash}`;
  }
  return null;
}

/**
 * Opens a URL in Safari itself rather than in the web view. Safari is the browser
 * that follows the anxhify://auth/callback redirect back into the app; the
 * in-app SFSafariViewController sheet does not hand custom schemes back.
 */
export async function openInSystemBrowser(url: string): Promise<void> {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url, windowName: '_system' });
}

/** Sends the player to a deep link's route (a full load, like the desktop shell's loadURL). */
function followDeepLink(rawUrl: string): void {
  const target = deepLinkTarget(rawUrl);
  if (!target) return;
  const here = `${window.location.pathname}${window.location.search}`;
  if (here === target) return;
  window.location.assign(target);
}

/** Keeps the status bar legible in both themes (the player has light and dark). */
function watchThemeForStatusBar(): void {
  const apply = (): void => {
    const dark = document.documentElement.dataset.theme !== 'light';
    // StatusBar names styles by the background they sit on: Dark = light text.
    void import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }))
      .catch(() => undefined);
  };
  apply();
  new MutationObserver(apply).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}

let installed = false;

/**
 * Wires the native shell's deep links into the player. A no-op in a browser;
 * called once from main.tsx.
 */
export async function installNativeShell(): Promise<void> {
  if (installed || !isNativeShell()) return;
  installed = true;
  watchThemeForStatusBar();
  try {
    const { App } = await import('@capacitor/app');
    void App.addListener('appUrlOpen', ({ url }) => followDeepLink(url));
    // A cold start from a link: the URL the app was launched with.
    const launch = await App.getLaunchUrl();
    if (launch?.url) followDeepLink(launch.url);
  } catch (error) {
    console.warn('ANXHIFY: deep links are unavailable', error);
  }
}
