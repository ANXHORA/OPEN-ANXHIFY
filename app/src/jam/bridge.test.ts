/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SESSION_KEY = 'anxhora.session.v1';

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jwt(sub: string, expSeconds: number): string {
  return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub, exp: expSeconds })}.signature`;
}

function bridgeAnswer(token: string, sub: string): Response {
  return new Response(
    JSON.stringify({ data_url: 'https://data.example', data_anon_key: 'anon-key', access_token: token, user_id: 'bridge-user', expires_in: 3600 }),
    { status: 200, headers: { Date: 'Wed, 30 Dec 2026 10:00:00 GMT' } },
  );
}

function signIn(accessToken: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken, refreshToken: 'r', expiresAt: Date.now() + 3_600_000 }));
}

describe('Jam bridge cache', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('exchanges once per ANXHORA ID token and serves the cache afterwards', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    signIn('id-token-1');
    const fetchMock = vi.fn(async () => bridgeAnswer(jwt('data-user-1', exp), 'data-user-1'));
    vi.stubGlobal('fetch', fetchMock);
    const session = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    session.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });

    const first = await bridge.jamIdentity();
    expect(first?.userId).toBe('data-user-1');
    expect(first?.dataUrl).toBe('https://data.example');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const second = await bridge.jamIdentity();
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('invalidateJamBridge drops the cache, so the next use re-exchanges', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    signIn('id-token-1');
    const fetchMock = vi.fn(async () => bridgeAnswer(jwt('data-user-1', exp), 'data-user-1'));
    vi.stubGlobal('fetch', fetchMock);
    const session = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    session.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });

    await bridge.jamIdentity();
    bridge.invalidateJamBridge();
    expect(bridge.peekJamIdentity()).toBeNull();
    await bridge.jamIdentity();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('an invalidation while an exchange is in flight discards that answer and does not cache it', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    signIn('id-token-1');
    let release!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (release = resolve)));
    vi.stubGlobal('fetch', fetchMock);
    const session = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    session.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });

    const pending = bridge.jamIdentity();
    bridge.invalidateJamBridge();
    release(bridgeAnswer(jwt('data-user-1', exp), 'data-user-1'));
    expect(await pending).toBeNull();
    expect(bridge.peekJamIdentity()).toBeNull();

    fetchMock.mockImplementation(async () => bridgeAnswer(jwt('data-user-1', exp), 'data-user-1'));
    const fresh = await bridge.jamIdentity();
    expect(fresh?.userId).toBe('data-user-1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a different ANXHORA ID never gets the previous account’s session, and signing out returns null', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    signIn('id-token-1');
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call++;
      return bridgeAnswer(jwt(`data-user-${call}`, exp), `data-user-${call}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const session = await import('@/anxhora/session');
    const bridge = await import('./bridge');
    session.setAnxhoraSession({ accessToken: 'id-token-1', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });
    expect((await bridge.jamIdentity())?.userId).toBe('data-user-1');

    // A second person signs in on the same browser: the cached session belonged to the first.
    session.setAnxhoraSession({ accessToken: 'id-token-2', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 });
    expect(bridge.peekJamIdentity()).toBeNull();
    expect((await bridge.jamIdentity())?.userId).toBe('data-user-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    session.clearAnxhoraSession();
    expect(await bridge.jamIdentity()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
