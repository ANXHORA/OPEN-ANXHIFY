// Reading the ANXHORA ID account's preferences out of its sync document.
//
// The document (anxhora/sync.ts, the same one the Android app keeps in
// user_metadata.anxhify_sync) stores preferences as
//   prefs: { <name>: { t, b | i | f | s } }
// where <name> is the phone's SharedPreferences key. A backup restore on the
// phone puts those values back into its preference file; on the web player the
// same values land in the player's settings store (state/player.ts).
//
// Pure on purpose: no storage, no React. applyAccount.ts is the side that writes.

import type { SyncDoc } from './sync';

export type PlayerPrefKey =
  | 'shuffle'
  | 'repeat'
  | 'autoplay'
  | 'volume'
  | 'muted'
  | 'crossfadeSec'
  | 'automix'
  | 'automixBars'
  | 'showNerdStats'
  | 'preferMusicOnly'
  | 'syncSong';

export type PlayerPrefValue = boolean | number | string;

export interface DocPref {
  /** The name the document used (kept so the value can be written back under it). */
  source: string;
  key: PlayerPrefKey;
  value: PlayerPrefValue;
}

/** Document names → the web player's setting. Android's keys first, then the web's own. */
export const PREF_ALIASES: Readonly<Record<string, PlayerPrefKey>> = {
  // Android SharedPreferences (bitchord-android data/settings/AppSettings.kt)
  shuffle_enabled: 'shuffle',
  repeat_mode: 'repeat',
  autoplay: 'autoplay',
  crossfade_seconds: 'crossfadeSec',
  show_nerd_stats: 'showNerdStats',
  prefer_music_only: 'preferMusicOnly',
  // The web player's own names
  shuffle: 'shuffle',
  repeat: 'repeat',
  volume: 'volume',
  muted: 'muted',
  crossfadeSec: 'crossfadeSec',
  automix: 'automix',
  automixBars: 'automixBars',
  showNerdStats: 'showNerdStats',
  preferMusicOnly: 'preferMusicOnly',
  syncSong: 'syncSong',
};

type PrefEntry = { t?: number; b?: boolean; i?: number; f?: number; s?: string };

function rawValue(entry: PrefEntry): PlayerPrefValue | undefined {
  if (typeof entry.b === 'boolean') return entry.b;
  if (typeof entry.i === 'number' && Number.isFinite(entry.i)) return entry.i;
  if (typeof entry.f === 'number' && Number.isFinite(entry.f)) return entry.f;
  if (typeof entry.s === 'string') return entry.s;
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The value a setting can actually hold, or undefined when the document's is not one. */
function coerce(key: PlayerPrefKey, value: PlayerPrefValue): PlayerPrefValue | undefined {
  switch (key) {
    case 'shuffle':
    case 'autoplay':
    case 'muted':
    case 'automix':
    case 'showNerdStats':
    case 'preferMusicOnly':
    case 'syncSong':
      return typeof value === 'boolean' ? value : undefined;
    case 'repeat':
      return value === 'off' || value === 'all' || value === 'one' ? value : undefined;
    case 'volume':
      return typeof value === 'number' ? clamp(value, 0, 1) : undefined;
    case 'crossfadeSec':
      return typeof value === 'number' ? clamp(Math.round(value), 0, 60) : undefined;
    case 'automixBars':
      return typeof value === 'number' ? clamp(Math.round(value), 1, 64) : undefined;
  }
}

/**
 * The preferences the document asks for, one per setting, the newest entry
 * winning when a document carries both an Android name and a web name for it.
 */
export function prefsFromDoc(doc: SyncDoc | null | undefined): DocPref[] {
  const prefs = doc?.prefs;
  if (!prefs || typeof prefs !== 'object') return [];
  const byKey = new Map<PlayerPrefKey, { source: string; value: PlayerPrefValue; stamp: number }>();
  for (const [source, entry] of Object.entries(prefs)) {
    const key = PREF_ALIASES[source];
    if (!key || !entry || typeof entry !== 'object') continue;
    const raw = rawValue(entry as PrefEntry);
    if (raw === undefined) continue;
    const value = coerce(key, raw);
    if (value === undefined) continue;
    const stamp = Number((entry as PrefEntry).t ?? 0);
    const held = byKey.get(key);
    if (!held || stamp > held.stamp) byKey.set(key, { source, value, stamp: Number.isFinite(stamp) ? stamp : 0 });
  }
  return [...byKey.entries()].map(([key, { source, value }]) => ({ source, key, value }));
}
