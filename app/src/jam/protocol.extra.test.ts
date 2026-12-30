import { describe, expect, it } from 'vitest';
import { clampServerTimestamp, FUTURE_TOLERANCE_MS, looksLikeInviteCode, roomCodeFromInput } from './protocol';

describe('invite parsing (one parser for the Join button and joinRoom)', () => {
  it('accepts full links, /jam links, scheme-less pastes and bare codes', () => {
    expect(roomCodeFromInput('https://anxhify.anxhora.shop/ABC123')).toBe('ABC123');
    expect(roomCodeFromInput('https://anxhify.anxhora.shop/jam/abc123')).toBe('ABC123');
    expect(roomCodeFromInput('anxhify.anxhora.shop/ABC123')).toBe('ABC123');
    expect(roomCodeFromInput('anxhify.anxhora.shop/jam/abc123')).toBe('ABC123');
    expect(roomCodeFromInput('anxhify.anxhora.shop/ABC123?ref=chat')).toBe('ABC123');
    expect(roomCodeFromInput('  abc123 ')).toBe('ABC123');
    expect(roomCodeFromInput('nothing here')).toBeNull();
    expect(roomCodeFromInput('')).toBeNull();
  });

  it('bare-path invites need a digit, so ordinary unknown words are 404, not Jam invites', () => {
    expect(looksLikeInviteCode('abc123')).toBe(true);
    expect(looksLikeInviteCode('ABCD12')).toBe(true);
    expect(looksLikeInviteCode('artist')).toBe(false);
    expect(looksLikeInviteCode('spotfy')).toBe(false);
    expect(looksLikeInviteCode('ABCDEF')).toBe(false);
    expect(looksLikeInviteCode('')).toBe(false);
  });
});

describe('clampServerTimestamp', () => {
  it('clamps a fast peer’s future timestamp to now + tolerance, leaving the past alone', () => {
    const now = 1_000_000;
    expect(clampServerTimestamp(now + 60_000, now, 0)).toBe(now + FUTURE_TOLERANCE_MS);
    expect(clampServerTimestamp(now - 5, now, 0)).toBe(now - 5);
    // A missing timestamp is taken as the server's now.
    expect(clampServerTimestamp(0, now, 500)).toBe(now + 500);
  });
});
