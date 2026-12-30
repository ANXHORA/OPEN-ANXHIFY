import type { Track } from '@/data/music/types';
import {
  artistLine,
  artistSet,
  isSameRecording,
  normalisedTitle,
  PER_ARTIST_LIMIT,
  SEED_ARTIST_LIMIT,
  type Candidate,
} from '@/playback/queue/builder';

/**
 * The radio / AutoPlay recommendation filters — the Android fork's engine
 * rules (HomeRecommendationEngine's `isVideo || isPodcast` gate, the 11-char
 * YouTube id, title + artist required) plus the web player's "already
 * recommended" memory.
 *
 * Port of the parts of Autoplay.kt / QueueBuilder.kt the web player needs:
 *  - only real catalogue songs: no music videos (isVideo), no podcast
 *    episodes (isPodcast), only 11-character YouTube ids that carry both a
 *    title and an artist;
 *  - never the same recording twice: by video id, by normalised
 *    title+artists (only when the whole credit is the same) and by
 *    QueueBuilder.isSameRecording (the audio and video cuts of one track bill
 *    differently);
 *  - never anything already played, queued, or recommended earlier in the
 *    same station / AutoPlay seed;
 *  - the per-artist caps, so a station does not become one artist's catalogue.
 *
 * The memory is deliberately NOT global: one Set per station (a Start radio
 * call) or per AutoPlay seed, in a small LRU, and each Set is bounded. A second
 * Start radio for the same song is a new station and gets a fresh Set, so it
 * is never starved by (or starved of) the first one's suggestions.
 */

/** A YouTube video id is exactly 11 characters of [A-Za-z0-9_-]. */
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/** A watch-queue candidate: a track, whether it is a music video, and whether it is a podcast episode. */
export interface RadioCandidate extends Candidate {
  isPodcast?: boolean;
}

/** How many station/seed scopes are kept, and how many keys one scope may hold. */
export const MAX_RADIO_SCOPES = 16;
export const MAX_KEYS_PER_SCOPE = 400;

const scopes = new Map<string, Set<string>>();

/**
 * The memory of one station (`station:<token>`) or AutoPlay seed
 * (`autoplay:<videoId>`). LRU over scopes; each Set bounded by
 * MAX_KEYS_PER_SCOPE (oldest keys fall out first).
 */
export function radioScope(id: string): Set<string> {
  const existing = scopes.get(id);
  if (existing) {
    // Refresh its place in the LRU.
    scopes.delete(id);
    scopes.set(id, existing);
    return existing;
  }
  while (scopes.size >= MAX_RADIO_SCOPES) {
    const oldest = scopes.keys().next().value;
    if (oldest === undefined) break;
    scopes.delete(oldest);
  }
  const scope = new Set<string>();
  scopes.set(id, scope);
  return scope;
}

/** Drops a scope (a station that was stopped). */
export function forgetRadioScope(id: string): void {
  scopes.delete(id);
}

/** Drops every scope (tests, sign-out). */
export function resetRadioScopes(): void {
  scopes.clear();
}

/**
 * `normalisedTitle|artist1,artist2,…` — the recording's identity besides its
 * video id. The whole credit set, sorted, so two different collaborations that
 * merely share a lead artist are not treated as one track.
 */
export function recordingKey(track: Track): string {
  const title = normalisedTitle(track.title);
  const artists = [...artistSet(artistLine(track))].sort().join(',');
  return `${title}|${artists}`;
}

function remember(scope: Set<string>, track: Track): void {
  for (const key of [track.videoId, recordingKey(track)]) {
    if (scope.has(key)) continue;
    scope.add(key);
    while (scope.size > MAX_KEYS_PER_SCOPE) {
      const oldest = scope.values().next().value;
      if (oldest === undefined) break;
      scope.delete(oldest);
    }
  }
}

/** Whether [track] was already recommended in [scope]. */
export function isRecommended(scope: ReadonlySet<string>, track: Track): boolean {
  return scope.has(track.videoId) || scope.has(recordingKey(track));
}

/** The Android engine's song gate: a catalogue song with an id, a title and an artist. */
export function isRadioSong(candidate: RadioCandidate): boolean {
  const track = candidate.track;
  if (candidate.isVideo || candidate.isPodcast) return false;
  if (!YOUTUBE_ID_PATTERN.test(track.videoId)) return false;
  return track.title.trim().length > 0 && artistLine(track).trim().length > 0;
}

/**
 * The candidates worth appending after [existing]: only songs, nothing already
 * in the queue or recommended in [scope], nothing repeated, at most [limit].
 * What is returned is then remembered in [scope].
 */
export function extendRadio(
  existing: readonly Track[],
  candidates: readonly RadioCandidate[],
  limit: number,
  scope: Set<string> = new Set<string>(),
): Track[] {
  if (limit <= 0) return [];
  const taken = [...existing];
  const out: Track[] = [];
  const perArtist = new Map<string, number>();
  const last = existing.at(-1);
  const seedArtists = last ? artistSet(artistLine(last)) : new Set<string>();

  for (const candidate of candidates) {
    if (out.length >= limit) break;
    if (!isRadioSong(candidate)) continue;
    const track = candidate.track;
    if (isRecommended(scope, track)) continue;
    if (taken.some((other) => isSameRecording(other, track))) continue;

    const artists = [...artistSet(artistLine(track))];
    const key = [...artists].sort()[0];
    if (key !== undefined) {
      const cap = artists.some((a) => seedArtists.has(a)) ? SEED_ARTIST_LIMIT : PER_ARTIST_LIMIT;
      const played = perArtist.get(key) ?? 0;
      if (played >= cap) continue;
      perArtist.set(key, played + 1);
    }

    taken.push(track);
    out.push(track);
  }
  for (const track of out) remember(scope, track);
  return out;
}
