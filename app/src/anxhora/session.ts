// ANXHORA ID session for the web player.
//
// Sign-in happens on id.anxhora.shop (never here). That page hands the Supabase
// session back to /anxhora-auth?access_token=…&refresh_token=…&expires_in=…&state=…
// and we keep it in localStorage. Same account as the Android app.

import { isNativeShell, openInSystemBrowser } from './nativeShell';

export interface AnxhoraSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email?: string;
}

const KEY = 'anxhora.session.v1';
const listeners = new Set<() => void>();

function read(): AnxhoraSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as AnxhoraSession;
    if (!s.accessToken) return null;
    return s;
  } catch {
    return null;
  }
}

let current: AnxhoraSession | null = read();

export function getAnxhoraSession(): AnxhoraSession | null {
  return current;
}

export function setAnxhoraSession(s: AnxhoraSession): void {
  current = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

export function clearAnxhoraSession(): void {
  current = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function subscribeAnxhora(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * Where id.anxhora.shop hands the session back to.
 *
 * A browser gets `<origin>/anxhora-auth`. The desktop app is served from app://anxhify,
 * a scheme only its own process understands, and id.anxhora.shop rejects that target as
 * an invalid link ("This sign-in link is not valid"). The desktop registers the
 * anxhify:// scheme instead - the same callback the Android app uses, already allowed -
 * and its main process turns the callback into a load of its own /anxhora-auth page.
 *
 * The iPhone app (Capacitor, app/ios) is the same: it registers anxhify:// in its
 * Info.plist, signs in through Safari (a web view cannot follow a custom scheme
 * back to itself), and nativeShell.ts turns the callback into the same
 * /anxhora-auth route.
 */
const CALLBACK = 'anxhify://auth/callback';

/** True inside the Electron desktop shell (app://anxhify). */
export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'app:';
}

/** Where id.anxhora.shop hands the session back to for this shell. */
function callbackFor(base: string): string {
  if (isDesktopShell() || isNativeShell()) return CALLBACK;
  return `${window.location.origin}${base.replace(/\/$/, '')}/anxhora-auth`;
}

/** Opens ANXHORA ID sign-in; the browser returns to <base>anxhora-auth. */
export function startAnxhoraSignIn(returnTo = '/'): void {
  const base = import.meta.env.BASE_URL || '/';
  const url = `https://id.anxhora.shop/auth/app?redirect=${encodeURIComponent(callbackFor(base))}&state=${encodeURIComponent(returnTo)}`;
  if (isNativeShell()) {
    // iPhone/iPad: Safari opens ANXHORA ID and returns through anxhify://auth/callback;
    // the web view itself never leaves the player.
    void openInSystemBrowser(url);
    return;
  }
  window.location.href = url;
}
