// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { applySyncDocToPlayer } from './applyAccount';
import { readLocalDoc } from './sync';
import { usePlayer } from '@/state/player';

const DOC = {
  v: 2,
  updatedAt: 100,
  prefs: {
    shuffle_enabled: { t: 100, b: true },
    repeat_mode: { t: 100, s: 'all' as const },
    autoplay: { t: 100, b: false },
    crossfade_seconds: { t: 100, i: 6 },
    show_nerd_stats: { t: 100, b: true },
    prefer_music_only: { t: 100, b: true },
  },
};

beforeEach(() => {
  localStorage.clear();
  usePlayer.setState({
    shuffle: false,
    repeat: 'off',
    autoplay: true,
    crossfadeSec: 0,
    showNerdStats: false,
    preferMusicOnly: false,
  });
});

describe('applySyncDocToPlayer', () => {
  it('puts the account’s settings into the player and saves them like a click in Settings', () => {
    const applied = applySyncDocToPlayer(DOC);

    expect(applied.sort()).toEqual(['autoplay', 'crossfadeSec', 'preferMusicOnly', 'repeat', 'showNerdStats', 'shuffle']);

    const state = usePlayer.getState();
    expect(state.shuffle).toBe(true);
    expect(state.repeat).toBe('all');
    expect(state.autoplay).toBe(false);
    expect(state.crossfadeSec).toBe(6);
    expect(state.showNerdStats).toBe(true);
    expect(state.preferMusicOnly).toBe(true);

    // Persisted the way the settings store writes it, so it survives a reload.
    const saved = JSON.parse(localStorage.getItem('anxhify:player') ?? '{}') as Record<string, unknown>;
    expect(saved.shuffle).toBe(true);
    expect(saved.repeat).toBe('all');
    expect(saved.crossfadeSec).toBe(6);
    expect(saved.showNerdStats).toBe(true);
    expect(saved.preferMusicOnly).toBe(true);
  });

  it('stamps what it applied back into the local document, under the account’s own name', () => {
    applySyncDocToPlayer(DOC);
    const prefs = readLocalDoc().prefs ?? {};
    expect(prefs.crossfade_seconds).toMatchObject({ i: 6 });
    expect(prefs.crossfade_seconds!.t).toBeGreaterThan(100);
    expect(prefs.shuffle_enabled).toMatchObject({ b: true });
  });

  it('is a no-op the second time, so a sync does not churn the document', () => {
    applySyncDocToPlayer(DOC);
    expect(applySyncDocToPlayer(DOC)).toEqual([]);
  });

  it('leaves settings the document says nothing about alone', () => {
    usePlayer.setState({ volume: 0.4, muted: true, syncSong: false });
    applySyncDocToPlayer({ v: 2, updatedAt: 0, prefs: { crossfade_seconds: { t: 1, i: 3 } } });
    expect(usePlayer.getState().volume).toBe(0.4);
    expect(usePlayer.getState().muted).toBe(true);
    expect(usePlayer.getState().syncSong).toBe(false);
    expect(usePlayer.getState().crossfadeSec).toBe(3);
  });
});
