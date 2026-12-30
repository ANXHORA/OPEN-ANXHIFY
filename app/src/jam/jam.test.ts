import { describe, expect, it } from 'vitest';
import {
  estimateClockOffsetMs,
  jamEventType,
  jamInviteLink,
  jamTopic,
  needsResync,
  normalizeRoomCode,
  parseJamEvent,
  roomCodeFromInput,
  roomOf,
  shouldApply,
  targetPositionMs,
} from './protocol';

describe('Jam protocol', () => {
  it('names the channel the Android app joins', () => {
    expect(jamTopic('ABC123')).toBe('jam:abc123');
    expect(jamTopic('  abc123 ')).toBe('jam:abc123');
  });

  it('accepts the room-code contract (6–8 of A-Z0-9), normalising case and space', () => {
    expect(normalizeRoomCode(' abc123 ')).toBe('ABC123');
    expect(normalizeRoomCode('abcd1234')).toBe('ABCD1234');
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    expect(normalizeRoomCode('ABC-123')).toBeNull();
    expect(normalizeRoomCode('')).toBeNull();
  });

  it('reads a code out of an invite link', () => {
    expect(roomCodeFromInput('https://anxhify.anxhora.shop/ABC123')).toBe('ABC123');
    expect(roomCodeFromInput('https://anxhify.anxhora.shop/jam/abc123')).toBe('ABC123');
    expect(roomCodeFromInput('abc123')).toBe('ABC123');
    expect(roomCodeFromInput('https://example.com/')).toBeNull();
    expect(jamInviteLink('abc123')).toBe('https://anxhify.anxhora.shop/ABC123');
  });

  it('drops an event without an id and parses the snake_case payload', () => {
    expect(parseJamEvent({ position_ms: 5 })).toBeNull();
    expect(
      parseJamEvent({
        event_id: 'e1',
        song_id: 'vid',
        position_ms: 1200,
        is_playing: true,
        server_ts_ms: 1000,
        sender_id: 'u1',
        control_mode: 'owner',
      }),
    ).toEqual({
      event_id: 'e1',
      song_id: 'vid',
      position_ms: 1200,
      is_playing: true,
      server_ts_ms: 1000,
      sender_id: 'u1',
      room_code: null,
      control_mode: 'owner',
      host_id: null,
      text: null,
      display_name: null,
    });
    expect(jamEventType('control_mode_changed')).toBe('CONTROL_MODE_CHANGED');
    expect(jamEventType('NOPE')).toBeNull();
  });

  it('predicts position from the snapshot and the server clock (PlaybackSync.kt)', () => {
    const offset = estimateClockOffsetMs(10_000, 9_000); // server is 1s ahead
    expect(offset).toBe(1000);
    // Playing: 1200ms at server 10_000; local now 12_000 → server now 13_000 → 1200 + 3000.
    expect(targetPositionMs({ positionMs: 1200, isPlaying: true, serverTsMs: 10_000 }, 12_000, offset)).toBe(4200);
    // Paused: exact, never advances.
    expect(targetPositionMs({ positionMs: 1200, isPlaying: false, serverTsMs: 10_000 }, 12_000, offset)).toBe(1200);
    // A server timestamp far in the future is clamped, not chased backwards.
    expect(targetPositionMs({ positionMs: 1200, isPlaying: true, serverTsMs: 99_000 }, 12_000, offset)).toBe(1200);
    expect(needsResync(1000, 2000)).toBe(true);
    expect(needsResync(1000, 1500)).toBe(false);
  });

  it('applies an event once and never applies a strictly older one', () => {
    const seen = new Set(['a']);
    expect(shouldApply('a', 200, seen, 100)).toBe(false);
    expect(shouldApply('b', 99, seen, 100)).toBe(false);
    expect(shouldApply('b', 100, seen, 100)).toBe(true);
    expect(shouldApply('', 200, seen, 100)).toBe(false);
  });

  it('reads a rooms row tolerantly', () => {
    expect(roomOf({ id: 'r1', room_code: 'ABC123', owner_id: 'u1', current_song_id: 'v', current_position_ms: 42, is_playing: true, guest_controls: false })).toMatchObject({
      id: 'r1',
      roomCode: 'ABC123',
      ownerId: 'u1',
      currentSongId: 'v',
      currentPositionMs: 42,
      isPlaying: true,
      guestControls: false,
    });
    expect(roomOf({ room_code: 'ABC123' })).toBeNull();
  });
});
