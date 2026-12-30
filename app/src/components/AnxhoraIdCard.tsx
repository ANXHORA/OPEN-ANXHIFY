import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import {
  clearAnxhoraSession,
  getAnxhoraSession,
  startAnxhoraSignIn,
  subscribeAnxhora,
} from '@/anxhora/session';
import { ANXHORA_SUPABASE_ANON_KEY, ANXHORA_SUPABASE_URL } from '@/anxhora/config';
import { syncAnxhora } from '@/anxhora/sync';

export function useAnxhoraSession() {
  return useSyncExternalStore(subscribeAnxhora, getAnxhoraSession, () => null);
}

/** ANXHORA ID card for Settings -> Account. */
export function AnxhoraIdCard() {
  const session = useAnxhoraSession();
  const location = useLocation();
  const [email, setEmail] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');

  useEffect(() => {
    let cancelled = false;
    if (!session) {
      setEmail(null);
      return;
    }
    void fetch(`${ANXHORA_SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${session.accessToken}`, apikey: ANXHORA_SUPABASE_ANON_KEY },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!cancelled && u?.email) setEmail(u.email as string);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session]);

  const runSync = useCallback(() => {
    if (!session) return;
    setSyncState('syncing');
    void syncAnxhora(session).then((r) => setSyncState(r.ok ? 'ok' : 'error'));
  }, [session]);

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-[15px] font-medium">ANXHORA ID</p>
        <p className="truncate text-[13px] opacity-60">
          {session
            ? (email ?? 'Signed in') +
              (syncState === 'syncing'
                ? ' · syncing…'
                : syncState === 'ok'
                  ? ' · synced'
                  : syncState === 'error'
                    ? ' · sync failed'
                    : '')
            : 'Same account on web and the Android app'}
        </p>
      </div>
      {session ? (
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={runSync}
            disabled={syncState === 'syncing'}
            className="rounded-full border border-white/15 px-4 py-1.5 text-[13px] font-medium hover:bg-white/10 disabled:opacity-50"
          >
            Sync now
          </button>
          <button
            type="button"
            onClick={() => clearAnxhoraSession()}
            className="rounded-full border border-white/15 px-4 py-1.5 text-[13px] font-medium hover:bg-white/10"
          >
            Sign out
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => startAnxhoraSignIn(location.pathname)}
          className="shrink-0 rounded-full bg-white px-4 py-1.5 text-[13px] font-semibold text-black hover:bg-white/90"
        >
          Sign in
        </button>
      )}
    </div>
  );
}
