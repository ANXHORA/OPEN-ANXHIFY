import { describe, expect, it } from 'vitest';
import { deepLinkTarget } from './deepLinks';

describe('deepLinkTarget', () => {
  it('turns the ANXHORA ID callback into the player’s auth page', () => {
    expect(deepLinkTarget('anxhify://auth/callback?access_token=a&refresh_token=b&expires_in=3600&state=%2F')).toBe(
      '/anxhora-auth?access_token=a&refresh_token=b&expires_in=3600&state=%2F',
    );
    expect(deepLinkTarget('anxhify://auth/callback')).toBeNull();
  });

  it('turns Listen Together and Jam invites into the player’s routes', () => {
    expect(deepLinkTarget('anxhify://party/ab12cd')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('anxhify://party/AB12CD?server=jam.example.com')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('anxhify://jam/ab12cd')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/jam/ab12cd')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/invite/ab12cd?server=jam.example.com')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/party/ab12cd')).toBe('/jam/AB12CD');
    expect(deepLinkTarget('https://anxhify.anxhora.shop/AB12CD')).toBe('/jam/AB12CD');
  });

  it('leaves ordinary pages and other links to the browser', () => {
    expect(deepLinkTarget('https://anxhify.anxhora.shop/download')).toBeNull();
    expect(deepLinkTarget('https://anxhify.anxhora.shop/privacy')).toBeNull();
    expect(deepLinkTarget('https://example.com/jam/AB12CD')).toBeNull();
    expect(deepLinkTarget('anxhify://settings/theme')).toBeNull();
    expect(deepLinkTarget('not a url')).toBeNull();
  });
});
