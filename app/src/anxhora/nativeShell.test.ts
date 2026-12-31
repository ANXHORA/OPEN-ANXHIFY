import { describe, expect, it } from 'vitest';
import { deepLinkTarget } from './nativeShell';

describe('deepLinkTarget', () => {
  it('turns the ANXHORA ID callback into the auth page, query intact', () => {
    expect(deepLinkTarget('anxhify://auth/callback?access_token=a&refresh_token=r&expires_in=3600&state=%2Fsettings')).toBe(
      '/anxhora-auth?access_token=a&refresh_token=r&expires_in=3600&state=%2Fsettings',
    );
  });

  it('ignores an auth callback without a query', () => {
    expect(deepLinkTarget('anxhify://auth/callback')).toBeNull();
    expect(deepLinkTarget('anxhify://auth/other?access_token=a')).toBeNull();
  });

  it('turns an old party link into the Jam room (there is one room system now)', () => {
    expect(deepLinkTarget('anxhify://party/AB12CD')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('anxhify://party/AB12CD?server=jam.example.com')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/invite/AB12CD?server=jam.example.com')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/party/AB12CD')).toBe('/jam/AB12CD');
  });

  it('passes universal links on anxhify.anxhora.shop through as routes', () => {
    expect(deepLinkTarget('https://anxhify.anxhora.shop/invite/AB12CD')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/jam/AB12CD?server=x')).toBe('/jam/AB12CD?server=x');
    expect(deepLinkTarget('https://other.example/invite/AB12CD')).toBeNull();
  });

  it('ignores anything else', () => {
    expect(deepLinkTarget('not a url')).toBeNull();
    expect(deepLinkTarget('https://anxhify.anxhora.shop.evil.example/invite/AB12CD')).toBeNull();
    expect(deepLinkTarget('anxhify://settings')).toBeNull();
  });
});
