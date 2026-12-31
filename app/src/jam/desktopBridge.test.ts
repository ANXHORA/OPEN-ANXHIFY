/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SESSION_KEY = 'anxhora.session.v1';

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jwt(sub: string, expSeconds: number): string {
  return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub, exp: expSeconds })}.signature`;
}

function signIn(accessToken: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken, refreshToken: 'r', expiresAt: Date.now() + 3_600_000 }));
}

/**
 * In the Electron desktop shell the ANXHORA ID token is exchanged for a Jam
 * data-project session by the main process (desktop/src/jamBridge.ts): the API
 * sends no CORS headers, so a fetch from app://anxhify can never read the answer.
 */
describe('Jam bridge in the desktop shell', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });
  afterEach(() => {
    delete (window as { anxhifyDesktop?: unknown }).anxhifyDesktop;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exchanges through the main process, with no cross-origin fetch from app://anxhify', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    signIn('id-token-1');
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);
    const session = vi.fn(async () => ({
      status: 200,
      body: {
        data_url: 'https://data.example',
        data_anon_key: 'anon-key',
        access_token: jwt('data-user-9', exp),
        user_id: 'bridge-user',
        expires_in: 3600,
      },
      serverNowMs: Date.parse('Wed, 30 Dec 2026 10:00:00 GMT'),
    }));
    (window as { anxhifyDesktop?: unknown }).anxhifyDesktop = { anxhoraJam: { session } };
    const auth = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    auth.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });

    const identity = await bridge.jamIdentity();
    expect(session).toHaveBeenCalledWith('id-token-1');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(identity?.userId).toBe('data-user-9');
    expect(identity?.dataUrl).toBe('https://data.example');
    expect(identity?.serverNowMs).toBe(Date.parse('Wed, 30 Dec 2026 10:00:00 GMT'));
  });

  it('reports no session when the main process says the bridge refused', async () => {
    signIn('id-token-1');
    vi.stubGlobal('fetch', vi.fn());
    (window as { anxhifyDesktop?: unknown }).anxhifyDesktop = {
      anxhoraJam: { session: vi.fn(async () => ({ status: 401, body: { error: 'invalid_token' }, serverNowMs: Date.now() })) },
    };
    const auth = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    auth.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });
    expect(await bridge.jamIdentity()).toBeNull();
  });
});
