// ANXHORA ID session for the web player.
//
// Sign-in happens on id.anxhora.shop (never here). That page hands the Supabase
// session back to /anxhora-auth?access_token=…&refresh_token=…&expires_in=…&state=…
// and we keep it in localStorage. Same account as the Android app.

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

/** Opens ANXHORA ID sign-in; the browser returns to <base>anxhora-auth. */
export function startAnxhoraSignIn(returnTo = '/'): void {
  const base = import.meta.env.BASE_URL || '/';
  const redirect = `${window.location.origin}${base.replace(/\/$/, '')}/anxhora-auth`;
  const url = `https://id.anxhora.shop/auth/app?redirect=${encodeURIComponent(redirect)}&state=${encodeURIComponent(returnTo)}`;
  window.location.href = url;
}
