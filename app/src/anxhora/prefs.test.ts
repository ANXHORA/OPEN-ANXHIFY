import { describe, expect, it } from 'vitest';
import { prefsFromDoc } from './prefs';
import type { SyncDoc } from './sync';

function doc(prefs: SyncDoc['prefs']): SyncDoc {
  return { v: 2, updatedAt: 1, prefs };
}

describe('prefsFromDoc', () => {
  it('reads the Android app’s preference names', () => {
    const out = prefsFromDoc(
      doc({
        shuffle_enabled: { t: 10, b: true },
        repeat_mode: { t: 10, s: 'all' },
        autoplay: { t: 10, b: false },
        crossfade_seconds: { t: 10, i: 6 },
        show_nerd_stats: { t: 10, b: true },
        prefer_music_only: { t: 10, b: true },
      }),
    );
    expect(out.map((p) => [p.key, p.value])).toEqual([
      ['shuffle', true],
      ['repeat', 'all'],
      ['autoplay', false],
      ['crossfadeSec', 6],
      ['showNerdStats', true],
      ['preferMusicOnly', true],
    ]);
    expect(out[0]!.source).toBe('shuffle_enabled');
  });

  it('ignores names it does not know and values of the wrong type', () => {
    const out = prefsFromDoc(
      doc({
        last_seen_announcement: { t: 10, s: '3.3.5' },
        shuffle_enabled: { t: 10, s: 'yes' },
        repeat_mode: { t: 10, s: 'sideways' },
        volume: { t: 10, s: 'loud' },
        autoplay: { t: 10, b: true },
      }),
    );
    expect(out).toEqual([{ source: 'autoplay', key: 'autoplay', value: true }]);
  });

  it('the newest entry wins when a document carries both names for one setting', () => {
    const out = prefsFromDoc(
      doc({
        shuffle_enabled: { t: 5, b: false },
        shuffle: { t: 9, b: true },
      }),
    );
    expect(out).toEqual([{ source: 'shuffle', key: 'shuffle', value: true }]);
  });

  it('clamps numbers into the range the setting can hold', () => {
    const out = prefsFromDoc(doc({ volume: { t: 1, f: 4.2 }, crossfade_seconds: { t: 1, i: -3 } }));
    expect(out.map((p) => [p.key, p.value])).toEqual([
      ['volume', 1],
      ['crossfadeSec', 0],
    ]);
  });

  it('no document or no prefs is no change', () => {
    expect(prefsFromDoc(null)).toEqual([]);
    expect(prefsFromDoc(undefined)).toEqual([]);
    expect(prefsFromDoc({ v: 2, updatedAt: 0 })).toEqual([]);
  });
});
