import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { fetchTrackLinks } from '@/data/music/api';
import { playTrack } from '@/components/music/play';
import type { Track } from '@/data/music/types';

/** /song/:videoId — a shared song opens here and starts playing. */
export default function SongPage() {
  const { id } = useParams();
  const [state, setState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [title, setTitle] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!id) {
      setState('error');
      return;
    }
    setState('loading');
    fetchTrackLinks(id)
      .then((track) => {
        if (cancelled) return;
        const playable: Track = track ?? {
          videoId: id,
          title: 'Shared song',
          artists: [],
          album: null,
          durationSec: null,
          explicit: false,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          index: null,
          plays: null,
        };
        setTitle(playable.title);
        playTrack(playable);
        setState('playing');
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-16 text-center">
      {state === 'loading' && <p className="text-sm opacity-70">Opening the shared song…</p>}
      {state === 'playing' && (
        <>
          <p className="text-sm opacity-70">Playing</p>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <Link to="/home" className="mt-3 rounded-full border border-white/15 px-5 py-2 text-sm hover:bg-white/10">
            Go to Home
          </Link>
        </>
      )}
      {state === 'error' && (
        <>
          <p className="text-sm opacity-70">This song link could not be opened.</p>
          <Link to="/home" className="mt-3 rounded-full border border-white/15 px-5 py-2 text-sm hover:bg-white/10">
            Go to Home
          </Link>
        </>
      )}
    </div>
  );
}
