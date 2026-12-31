import { afterEach, describe, expect, it, vi } from 'vitest';
import { pollDeviceSignIn, startDeviceSignIn } from './device';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const START_BODY = {
  device_code: 'dev-secret-code',
  user_code: 'BCDF-GHJK',
  purpose: 'signin',
  verification_uri: 'https://id.anxhora.shop/mytv',
  verification_uri_complete: 'https://id.anxhora.shop/mytv?code=BCDF-GHJK',
  expires_in: 600,
  interval: 5,
};

const TOKENS = {
  access_token: 'access-123',
  refresh_token: 'refresh-456',
  expires_in: 3600,
  token_type: 'bearer',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('startDeviceSignIn', () => {
  it('asks for a signin code and returns the QR payload', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, START_BODY));
    vi.stubGlobal('fetch', fetchMock);

    const result = await startDeviceSignIn();

    expect(result).toEqual({
      state: 'started',
      info: {
        deviceCode: 'dev-secret-code',
        userCode: 'BCDF-GHJK',
        verificationUri: 'https://id.anxhora.shop/mytv',
        verificationUriComplete: 'https://id.anxhora.shop/mytv?code=BCDF-GHJK',
        expiresIn: 600,
        interval: 5,
      },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/device/start');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      deviceName: expect.any(String),
      platform: expect.any(String),
      purpose: 'signin',
    });
  });

  it('reports a network failure without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(startDeviceSignIn()).resolves.toEqual({ state: 'network', message: 'Failed to fetch' });
  });

  it('reports a refusal as an error with the status and code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(429, { error: 'too_many_requests' })));
    const result = await startDeviceSignIn();
    expect(result).toMatchObject({ state: 'error', status: 429, code: 'too_many_requests' });
  });

  it('rejects an incomplete code pair', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { device_code: 'x' })));
    const result = await startDeviceSignIn();
    expect(result).toMatchObject({ state: 'error', code: 'malformed_response' });
  });
});

describe('pollDeviceSignIn', () => {
  it('pending → slow_down → approved, keeping the interval the server asks for', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(400, { error: 'authorization_pending', interval: 5 }))
      .mockResolvedValueOnce(json(429, { error: 'slow_down', interval: 10 }))
      .mockResolvedValueOnce(json(200, TOKENS));
    vi.stubGlobal('fetch', fetchMock);

    const first = await pollDeviceSignIn('dev-secret-code');
    expect(first).toEqual({ state: 'pending', interval: 5 });

    const second = await pollDeviceSignIn('dev-secret-code');
    expect(second).toEqual({ state: 'slow_down', interval: 10 });

    const third = await pollDeviceSignIn('dev-secret-code');
    expect(third).toEqual({
      state: 'approved',
      tokens: { accessToken: 'access-123', refreshToken: 'refresh-456', expiresIn: 3600, tokenType: 'bearer' },
    });

    for (const call of fetchMock.mock.calls) {
      const [url, init] = call as [string, RequestInit];
      expect(url).toBe('/api/device/poll');
      expect(JSON.parse(String(init.body))).toEqual({ device_code: 'dev-secret-code' });
    }
  });

  it('denied when the phone refuses (403)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(403, { error: 'access_denied' })));
    await expect(pollDeviceSignIn('dev-secret-code')).resolves.toEqual({ state: 'denied' });
  });

  it('expired when the code is past its ten minutes (410)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(410, { error: 'expired_token' })));
    await expect(pollDeviceSignIn('dev-secret-code')).resolves.toEqual({ state: 'expired' });
  });

  it('consumed when the session was already collected (409)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, { error: 'already_consumed' })));
    await expect(pollDeviceSignIn('dev-secret-code')).resolves.toEqual({ state: 'consumed' });
  });

  it('a dropped connection is a network state, not a denial', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(pollDeviceSignIn('dev-secret-code')).resolves.toEqual({ state: 'network', message: 'offline' });
  });

  it('an approval without a token is an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { token_type: 'bearer' })));
    await expect(pollDeviceSignIn('dev-secret-code')).resolves.toMatchObject({ state: 'error', code: 'malformed_response' });
  });

  it('a proxy HTML page does not look like an approval', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html><title>404</title>', { status: 404 })));
    const result = await pollDeviceSignIn('dev-secret-code');
    expect(result).toMatchObject({ state: 'error', status: 404 });
  });
});
