import { beforeEach, describe, expect, it } from 'vitest';
import type { Track } from '@/data/music/types';
import {
  extendRadio,
  isRadioSong,
  MAX_KEYS_PER_SCOPE,
  MAX_RADIO_SCOPES,
  radioScope,
  recordingKey,
  resetRadioScopes,
  type RadioCandidate,
} from './radio';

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
const video = (videoId: string, title: string, artist: string): RadioCandidate => ({
  track: track(videoId, title, artist, { video: true }),
  isVideo: true,
});
const podcast = (videoId: string, title: string, artist: string): RadioCandidate => ({
  track: track(videoId, title, artist),
  isVideo: false,
  isPodcast: true,
});

describe('radio filters (Android engine rules)', () => {
  beforeEach(() => resetRadioScopes());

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
    const out = extendRadio(
      [],
      [video('aaaaaaaaaaa', 'V', 'A'), podcast('bbbbbbbbbbb', 'P', 'A'), song('ccccccccccc', 'S', 'A')],
      10,
      radioScope('t1'),
    );
    expect(out.map((t) => t.videoId)).toEqual(['ccccccccccc']);
  });

  it('dedupes by videoId and by normalised title + the whole artist set', () => {
    expect(recordingKey(track('aaaaaaaaaaa', 'Kesariya (From "Brahmastra") | Official Video', 'Pritam, Arijit Singh'))).toBe(
      recordingKey(track('bbbbbbbbbbb', 'Kesariya', 'Arijit Singh, Pritam')),
    );
    // Only the whole credit set identifies a recording: a different collaboration with the same lead is not the same track.
    expect(recordingKey(track('ccccccccccc', 'Song', 'Arijit Singh, Pritam'))).not.toBe(recordingKey(track('ddddddddddd', 'Song', 'Arijit Singh')));
    const out = extendRadio(
      [],
      [song('aaaaaaaaaaa', 'Kesariya (From "Brahmastra")', 'Pritam, Arijit Singh'), song('bbbbbbbbbbb', 'Kesariya', 'Arijit Singh, Pritam')],
      10,
      radioScope('t2'),
    );
    expect(out.map((t) => t.videoId)).toEqual(['aaaaaaaaaaa']);
  });

  it('remembers within one station scope, and forgets with a new scope (a second Start radio is not starved)', () => {
    const existing = [track('aaaaaaaaaaa', 'Already Playing', 'Artist')];
    const station1 = radioScope('station:1');
    const first = extendRadio(existing, [song('bbbbbbbbbbb', 'Next One', 'Artist B'), song('ccccccccccc', 'Another', 'Artist C')], 10, station1);
    expect(first.map((t) => t.videoId)).toEqual(['bbbbbbbbbbb', 'ccccccccccc']);
    // Same station asking again (an AutoPlay-style top-up): nothing already recommended comes back.
    const again = extendRadio(
      existing,
      [song('bbbbbbbbbbb', 'Next One', 'Artist B'), song('ccccccccccc', 'Another', 'Artist C'), song('ddddddddddd', 'Fresh', 'Artist D')],
      10,
      station1,
    );
    expect(again.map((t) => t.videoId)).toEqual(['ddddddddddd']);
    // The same recording under another id (same title + artists) is refused inside the station too.
    expect(extendRadio(existing, [song('eeeeeeeeeee', 'Next One', 'Artist B')], 10, station1)).toEqual([]);
    // A second Start radio for the same song is a NEW station: the same candidates are served again.
    const station2 = radioScope('station:2');
    const second = extendRadio(existing, [song('bbbbbbbbbbb', 'Next One', 'Artist B'), song('ccccccccccc', 'Another', 'Artist C')], 10, station2);
    expect(second.map((t) => t.videoId)).toEqual(['bbbbbbbbbbb', 'ccccccccccc']);
    // And one station's memory never starves another seed's.
    expect(extendRadio([], [song('fffffffffff', 'F', 'F Artist')], 10, radioScope('autoplay:seed-one')).length).toBe(1);
    expect(extendRadio([], [song('fffffffffff', 'F', 'F Artist')], 10, radioScope('autoplay:seed-two')).length).toBe(1);
  });

  it('bounds every scope and the number of scopes kept', () => {
    const scope = radioScope('bounded');
    for (let i = 0; i < MAX_KEYS_PER_SCOPE; i++) {
      scope.add(`key-${i}`);
    }
    const out = extendRadio([], [song('aaaaaaaaaaa', 'One', 'Artist')], 10, scope);
    expect(out.length).toBe(1);
    expect(scope.size).toBeLessThanOrEqual(MAX_KEYS_PER_SCOPE);
    // The oldest keys were dropped first, the newest (what was just recommended) is kept.
    expect(scope.has('aaaaaaaaaaa')).toBe(true);
    expect(scope.has('key-0')).toBe(false);
    // Only MAX_RADIO_SCOPES scopes are kept: the least recently used one starts empty again.
    const oldest = radioScope('lru-oldest');
    oldest.add('marker');
    for (let i = 0; i < MAX_RADIO_SCOPES; i++) radioScope(`lru-${i}`);
    expect(radioScope('lru-oldest').has('marker')).toBe(false);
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
    const out = extendRadio([track('zzzzzzzzzzz', 'Seed', 'Seed Artist')], many, 10, radioScope('caps'));
    expect(out.filter((t) => t.artists[0]?.name === 'Seed Artist').length).toBe(4); // SEED_ARTIST_LIMIT
    expect(out.map((t) => t.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'fffffffffff']);
    expect(extendRadio([], [song('ggggggggggg', 'G', 'A'), song('hhhhhhhhhhh', 'H', 'B')], 1, radioScope('limit')).length).toBe(1);
  });
});
