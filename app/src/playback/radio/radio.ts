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
 * YouTube id, title + artist required) plus the web's own "already
 * recommended this session" memory.
 *
 * Port of the parts of Autoplay.kt / QueueBuilder.kt the web player needs:
 *  - only real catalogue songs: no music videos (isVideo), no podcast
 *    episodes (isPodcast), only 11-character YouTube ids that carry both a
 *    title and an artist;
 *  - never the same recording twice: by video id, by normalised title+artist
 *    and by QueueBuilder.isSameRecording (the audio and video cuts of one
 *    track bill differently);
 *  - never anything already played, queued, or recommended earlier in this
 *    session (a Set that lives for the page's lifetime);
 *  - the per-artist caps, so a station does not become one artist's catalogue.
 */

/** A YouTube video id is exactly 11 characters of [A-Za-z0-9_-]. */
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/** A watch-queue candidate: a track, whether it is a music video, and whether it is a podcast episode. */
export interface RadioCandidate extends Candidate {
  isPodcast?: boolean;
}

/**
 * Every id and `title|artist` key recommended this session — the page's own
 * memory, so a station topped up twice (or a second radio started later)
 * never repeats a suggestion.
 */
const recommended = new Set<string>();

/** `normalisedTitle|leadArtist` — the recording's identity besides its video id. */
export function recordingKey(track: Track): string {
  const title = normalisedTitle(track.title);
  const lead = [...artistSet(artistLine(track))].sort()[0] ?? '';
  return `${title}|${lead}`;
}

export function isRecommendedThisSession(track: Track): boolean {
  return recommended.has(track.videoId) || recommended.has(recordingKey(track));
}

/** Records [tracks] as recommended (and therefore as "already queued" for any later top-up). */
export function rememberRecommended(tracks: readonly Track[]): void {
  for (const track of tracks) {
    recommended.add(track.videoId);
    recommended.add(recordingKey(track));
  }
}

/** Forgets everything recommended so far (a fresh session; nothing in the app calls this mid-session). */
export function resetRadioSession(): void {
  recommended.clear();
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
 * in the queue or recommended this session, nothing repeated, at most [limit].
 */
export function extendRadio(
  existing: readonly Track[],
  candidates: readonly RadioCandidate[],
  limit: number,
  seen: ReadonlySet<string> = recommended,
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
    if (seen.has(track.videoId) || seen.has(recordingKey(track))) continue;
    if (taken.some((other) => isSameRecording(other, track))) continue;

    const artists = [...artistSet(artistLine(track))];
    const key = artists.sort()[0];
    if (key !== undefined) {
      const cap = artists.some((a) => seedArtists.has(a)) ? SEED_ARTIST_LIMIT : PER_ARTIST_LIMIT;
      const played = perArtist.get(key) ?? 0;
      if (played >= cap) continue;
      perArtist.set(key, played + 1);
    }

    taken.push(track);
    out.push(track);
  }
  rememberRecommended(out);
  return out;
}
