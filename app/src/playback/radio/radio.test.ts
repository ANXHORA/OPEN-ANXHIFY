import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import { extendRadio, isRadioSong, recordingKey, rememberRecommended, resetRadioSession, type RadioCandidate } from './radio';

const track = (videoId: string, title: string, artist: string, extra: Partial<Track> = {}): Track => ({
  videoId,
  title,
  artists: [{ name: artist, id: null }],
  album: { name: 'Album', id: null },
  durationSec: 200,
  explicit: false,
  thumbnail: null,
  index: null,
  plays: null,
  ...extra,
});

const song = (videoId: string, title: string, artist: string): RadioCandidate => ({ track: track(videoId, title, artist), isVideo: false });
const video = (videoId: string, title: string, artist: string): RadioCandidate => ({ track: track(videoId, title, artist, { video: true }), isVideo: true });
const podcast = (videoId: string, title: string, artist: string): RadioCandidate => ({
  track: track(videoId, title, artist),
  isVideo: false,
  isPodcast: true,
});

describe('radio filters (Android engine rules)', () => {
  beforeEach(() => resetRadioSession());

  it('keeps only 11-char ids with a title and an artist', () => {
    expect(isRadioSong(song('abcdefghijk', 'Song', 'Artist'))).toBe(true);
    expect(isRadioSong(song('short', 'Song', 'Artist'))).toBe(false);
    expect(isRadioSong(song('abcdefghijkl', 'Song', 'Artist'))).toBe(false);
    expect(isRadioSong(song('abcdefghijk', '   ', 'Artist'))).toBe(false);
    expect(isRadioSong(song('abcdefghijk', 'Song', ''))).toBe(false);
  });

  it('drops music videos and podcast episodes', () => {
    expect(isRadioSong(video('abcdefghijk', 'Song', 'Artist'))).toBe(false);
    expect(isRadioSong(podcast('abcdefghijk', 'Episode 1', 'Show'))).toBe(false);
    const out = extendRadio([], [video('aaaaaaaaaaa', 'V', 'A'), podcast('bbbbbbbbbbb', 'P', 'A'), song('ccccccccccc', 'S', 'A')], 10);
    expect(out.map((t) => t.videoId)).toEqual(['ccccccccccc']);
  });

  it('dedupes by videoId and by normalised title|artist across the audio and video cuts', () => {
    expect(recordingKey(track('aaaaaaaaaaa', 'Kesariya (From "Brahmastra") | Official Video', 'Pritam, Arijit Singh'))).toBe(
      recordingKey(track('bbbbbbbbbbb', 'Kesariya', 'Arijit Singh, Pritam')),
    );
    const out = extendRadio([], [song('aaaaaaaaaaa', 'Kesariya (From "Brahmastra")', 'Pritam, Arijit Singh'), song('bbbbbbbbbbb', 'Kesariya', 'Arijit Singh, Pritam')], 10);
    expect(out.map((t) => t.videoId)).toEqual(['aaaaaaaaaaa']);
  });

  it('never returns anything already in the queue or recommended earlier this session', () => {
    const existing = [track('aaaaaaaaaaa', 'Already Playing', 'Artist')];
    const first = extendRadio(existing, [song('bbbbbbbbbbb', 'Next One', 'Artist B'), song('ccccccccccc', 'Another', 'Artist C')], 10);
    expect(first.map((t) => t.videoId)).toEqual(['bbbbbbbbbbb', 'ccccccccccc']);
    // A second top-up asking the same radio again gets nothing it already recommended.
    const again = extendRadio(existing, [song('bbbbbbbbbbb', 'Next One', 'Artist B'), song('ccccccccccc', 'Another', 'Artist C'), song('ddddddddddd', 'Fresh', 'Artist D')], 10);
    expect(again.map((t) => t.videoId)).toEqual(['ddddddddddd']);
    // And the same recording under another id (same title|artist) is refused too.
    const otherCut = extendRadio(existing, [song('eeeeeeeeeee', 'Next One', 'Artist B')], 10);
    expect(otherCut).toEqual([]);
  });

  it('respects the limit and the per-artist caps', () => {
    const many = [
      song('aaaaaaaaaaa', 'One', 'Seed Artist'),
      song('bbbbbbbbbbb', 'Two', 'Seed Artist'),
      song('ccccccccccc', 'Three', 'Seed Artist'),
      song('ddddddddddd', 'Four', 'Seed Artist'),
      song('eeeeeeeeeee', 'Five', 'Seed Artist'),
      song('fffffffffff', 'Six', 'Other'),
    ];
    const out = extendRadio([track('zzzzzzzzzzz', 'Seed', 'Seed Artist')], many, 10);
    expect(out.filter((t) => t.artists[0]?.name === 'Seed Artist').length).toBe(4); // SEED_ARTIST_LIMIT
    expect(out.map((t) => t.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'fffffffffff']);
    expect(extendRadio([], [song('ggggggggggg', 'G', 'A'), song('hhhhhhhhhhh', 'H', 'B')], 1).length).toBe(1);
  });

  it('remembers what it recommended, and forgets on reset', () => {
    rememberRecommended([track('aaaaaaaaaaa', 'One', 'Artist')]);
    expect(extendRadio([], [song('aaaaaaaaaaa', 'One', 'Artist')], 10)).toEqual([]);
    resetRadioSession();
    expect(extendRadio([], [song('aaaaaaaaaaa', 'One', 'Artist')], 10).length).toBe(1);
  });
});
