// What happens after an ANXHORA ID sign-in, whichever way it was done (QR on
// the PC or the browser hand-off): the account's settings document is pulled,
// merged and written into the player's settings store — the same values a
// backup restore would put back — and the YouTube library is connected if it
// is not already.
//
// The document itself is anxhora/sync.ts's: syncAnxhora pulls it from
// user_metadata.anxhify_sync, merges it with what this device holds
// (mergeDocs, last-writer-wins per entry) and writes the result with
// writeLocalDoc. What was missing was the last hop — the document's `prefs`
// never reached the player's settings — and that is applySyncDocToPlayer.

import type { DetectedExtension, YtAuthState } from '@anxhify/shared/bridge';
import { queryClient } from '@/lib/queryClient';
import { extensionQueryKey } from '@/extension/useExtension';
import { ensureYtAuth } from '@/extension/useYtAuth';
import { usePlayer } from '@/state/player';
import { prefsFromDoc } from './prefs';
import { readLocalDoc, recordLocalPref, syncAnxhora, type SyncDoc } from './sync';
import type { AnxhoraSession } from './session';

/** The account's sign-in page for Google, the same address AccountButton opens. */
export const YT_SIGN_IN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://music.youtube.com/';

export interface ApplyAccountResult {
  /** The document was read, merged and (when it had moved) pushed back. */
  synced: boolean;
  pushed: boolean;
  /** The settings that changed on this device, by the player's own name. */
  applied: string[];
  error?: string;
}

/**
 * Puts the document's preferences into the player's settings store, through
 * the store's own setters so each change is validated, applied to what is
 * playing, and saved to localStorage exactly as a click in Settings would be.
 *
 * Each applied value is also stamped back into the local document
 * (recordLocalPref) so the next sync does not read the phone's older copy as
 * newer than the change that was just made here.
 */
export function applySyncDocToPlayer(doc: SyncDoc): string[] {
  const applied: string[] = [];
  for (const pref of prefsFromDoc(doc)) {
    const player = usePlayer.getState();
    switch (pref.key) {
      case 'shuffle':
        if (pref.value !== player.shuffle) {
          player.toggleShuffle();
          applied.push('shuffle');
        }
        break;
      case 'repeat':
        if (pref.value !== player.repeat) {
          player.setRepeat(pref.value as 'off' | 'all' | 'one');
          applied.push('repeat');
        }
        break;
      case 'autoplay':
        if (pref.value !== player.autoplay) {
          player.setAutoplay(Boolean(pref.value));
          applied.push('autoplay');
        }
        break;
      case 'volume':
        if (pref.value !== player.volume) {
          player.setVolume(Number(pref.value));
          applied.push('volume');
        }
        break;
      case 'muted':
        if (pref.value !== player.muted) {
          player.toggleMute();
          applied.push('muted');
        }
        break;
      case 'crossfadeSec':
        if (pref.value !== player.crossfadeSec) {
          player.setCrossfade(Number(pref.value));
          applied.push('crossfadeSec');
        }
        break;
      case 'automix':
        if (pref.value !== player.automix) {
          player.setAutomix(Boolean(pref.value));
          applied.push('automix');
        }
        break;
      case 'automixBars':
        if (pref.value !== player.automixBars) {
          player.setAutomixBars(Number(pref.value));
          applied.push('automixBars');
        }
        break;
      case 'showNerdStats':
        if (pref.value !== player.showNerdStats) {
          player.setShowNerdStats(Boolean(pref.value));
          applied.push('showNerdStats');
        }
        break;
      case 'preferMusicOnly':
        if (pref.value !== player.preferMusicOnly) {
          player.setPreferMusicOnly(Boolean(pref.value));
          applied.push('preferMusicOnly');
        }
        break;
      case 'syncSong':
        if (pref.value !== player.syncSong) {
          player.setSyncSong(Boolean(pref.value));
          applied.push('syncSong');
        }
        break;
    }
    if (applied[applied.length - 1] === pref.key) recordLocalPref(pref.source, pref.value);
  }
  return applied;
}

/**
 * The whole post-sign-in step: pull → merge → write → push (syncAnxhora), then
 * apply the merged preferences to the player.
 */
export async function applyAnxhoraAccount(session: AnxhoraSession): Promise<ApplyAccountResult> {
  const result = await syncAnxhora(session);
  // Even when the push failed the merged document is already in localStorage
  // (syncAnxhora writes before pushing), so what it holds is still worth applying.
  const applied = applySyncDocToPlayer(readLocalDoc());
  return { synced: result.ok, pushed: result.pushed, applied, ...(result.error ? { error: result.error } : {}) };
}

export type YoutubeLibraryResult = 'connected' | 'opened' | 'unavailable';

/**
 * Brings the YouTube library in when it is not already: the ANXHORA ID session
 * is not a YouTube session, so the library (likes, playlists, songs) only
 * arrives once this browser is signed in to Google too.
 *
 * Uses the existing flow — the same Google address AccountButton's "Continue
 * with Google" opens. In the desktop app a google.com link is caught by the
 * main window's window-open handler and opens in the app's own sign-in window
 * (desktop/src/windows.ts), which shares the session the bridge reads.
 */
export async function connectYoutubeLibrary(): Promise<YoutubeLibraryResult> {
  let auth: YtAuthState | null = null;
  try {
    auth = await ensureYtAuth();
  } catch {
    auth = null;
  }
  if (auth && auth.signedIn && auth.connected && auth.active) return 'connected';

  const extension = queryClient.getQueryData<DetectedExtension | null>(extensionQueryKey) ?? null;
  // No extension (the plain web player without it) and no desktop shell: there is
  // no YouTube session for ANXHIFY to read, so opening Google would not help.
  if (!extension && typeof window !== 'undefined' && window.location.protocol !== 'app:') return 'unavailable';

  if (typeof window === 'undefined') return 'unavailable';
  window.open(YT_SIGN_IN_URL, '_blank');
  return 'opened';
}
