import { Check, Copy, Crown, LogOut, Pause, Play, Send, Share2, Square, UserMinus, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AnxhoraIdCard, useAnxhoraSession } from '@/components/AnxhoraIdCard';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { JAM_CONTROL_EVERYONE, JAM_CONTROL_OWNER, type JamControlMode } from '@/jam/config';
import { jamInviteLink, normalizeRoomCode, roomCodeFromInput } from '@/jam/protocol';
import { jamCanControl, jamLivePositionMs, useJam } from '@/jam/session';
import { copyText } from '@/state/toast';
import { usePlayer } from '@/state/player';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const lede = 'mx-4 mb-4 type-body-tall text-secondary';
const errorText = 'mx-4 mt-3 type-callout text-red';
// The code, large, as Listen Together and the phone show it.
const invite = 'flex flex-col items-center gap-2.5 rounded-[10px] bg-quinary px-4 py-7 text-center';
const inviteCodeClass = 'type-[700_40px/48px] tracking-[0.18em]';

const CONTROL_OPTIONS: { value: JamControlMode; label: string }[] = [
  { value: JAM_CONTROL_EVERYONE, label: 'Everyone' },
  { value: JAM_CONTROL_OWNER, label: 'Only host' },
];

/**
 * Invite links are auto-joined once per page lifetime. Leaving, ending or a
 * failed join must not loop back into the same invite.
 */
const attemptedInvites = new Set<string>();

/**
 * ANXHIFY Jam in the web player: create a room or join one by code / invite
 * link (https://anxhify.anxhora.shop/<CODE>, /jam/<CODE>, or the bare code as
 * a path). Rooms live on the same Supabase data project as the Android app;
 * see jam/session.ts.
 */
export default function JamPage() {
  const params = useParams();
  const navigate = useNavigate();
  const inviteCode = normalizeRoomCode(params.code ?? '');
  const roomCode = useJam((s) => s.roomCode);

  // The room's own URL while in it (/jam/<CODE>), so Leave / End just go to /jam.
  useEffect(() => {
    if (roomCode && inviteCode !== roomCode) navigate(`/jam/${roomCode}`, { replace: true });
  }, [roomCode, inviteCode, navigate]);

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Jam" back fallback="/settings" />
      <div className={settingsUi.body}>
        {roomCode ? <InRoom /> : <StartOrJoin inviteCode={inviteCode} />}
      </div>
    </div>
  );
}

function SignInFirst() {
  return (
    <>
      <p className={settingsUi.footer}>Jam uses your ANXHORA ID — the same account as the Android app.</p>
      <section className={`${settingsUi.group} mt-3`}>
        <AnxhoraIdCard />
      </section>
    </>
  );
}

function StartOrJoin({ inviteCode }: { inviteCode: string | null }) {
  const navigate = useNavigate();
  const session = useAnxhoraSession();
  const signedIn = Boolean(session);
  const busy = useJam((s) => s.busy);
  const error = useJam((s) => s.error);
  const joinRoom = useJam((s) => s.joinRoom);
  const createRoom = useJam((s) => s.createRoom);
  const clearError = useJam((s) => s.clearError);
  const [title, setTitle] = useState('Listening Room');
  const [mode, setMode] = useState<JamControlMode>(JAM_CONTROL_EVERYONE);
  const [code, setCode] = useState('');
  const joined = useRef(false);

  // Opened from an invite link (/jam/ABC123, /ABC123 or the site root with a code): join once.
  useEffect(() => {
    if (!inviteCode || !signedIn) return;
    if (attemptedInvites.has(inviteCode)) {
      // Already tried in this page lifetime and not in a room (left, ended, or refused): back to Jam.
      if (!busy && !error) navigate('/jam', { replace: true });
      return;
    }
    if (joined.current) return;
    joined.current = true;
    attemptedInvites.add(inviteCode);
    clearError();
    void joinRoom(inviteCode);
  }, [inviteCode, signedIn, busy, error, navigate, joinRoom, clearError]);

  if (inviteCode && !signedIn) {
    return (
      <>
        <div className={invite}>
          <p className={inviteCodeClass}>{inviteCode}</p>
          <p className={settingsUi.footer}>You’ve been invited to a Jam room. Sign in to join it.</p>
        </div>
        <SignInFirst />
      </>
    );
  }

  if (inviteCode) {
    return (
      <>
        <div className={invite}>
          <p className={inviteCodeClass}>{inviteCode}</p>
          {error ? (
            <>
              <p className={settingsUi.footer}>Couldn’t join this room.</p>
              <span className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  className={settingsUi.primaryButton}
                  disabled={busy}
                  onClick={() => {
                    clearError();
                    void joinRoom(inviteCode);
                  }}
                >
                  {busy ? 'Joining…' : 'Try Again'}
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-pill bg-quaternary px-3.5 py-1.5 type-callout-emphasized"
                  onClick={() => {
                    clearError();
                    navigate('/jam', { replace: true });
                  }}
                >
                  Go to Jam
                </button>
              </span>
            </>
          ) : (
            <p className={settingsUi.footer}>{busy ? 'Joining the room…' : 'Opening the room…'}</p>
          )}
        </div>
        {error && <p className={errorText}>{error}</p>}
      </>
    );
  }

  const parsedCode = roomCodeFromInput(code);
  return (
    <>
      <p className={lede}>
        Listen to the same music at the same moment. Start a Jam room and share its code or link — everyone in the room follows the
        same song.
      </p>
      {!signedIn && <SignInFirst />}
      {error && <p className={errorText}>{error}</p>}

      <h2 className={settingsUi.sectionHeader}>Start a Room</h2>
      <section className={settingsUi.group}>
        <label className={settingsUi.controlRow}>
          <span>Room title</span>
          <input
            className={settingsUi.input}
            placeholder="Listening Room"
            value={title}
            maxLength={60}
            aria-label="Room title"
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <label className={settingsUi.controlRow}>
          <span className={settingsUi.rowText}>
            <span>Who can control</span>
            <span className={settingsUi.rowDetail}>
              {mode === JAM_CONTROL_EVERYONE ? 'Everyone in the room can play, pause and queue.' : 'Only the host controls playback.'}
            </span>
          </span>
          <Select label="Who can control" value={mode} options={CONTROL_OPTIONS} onChange={setMode} />
        </label>
        <div className={settingsUi.row}>
          <span className={settingsUi.rowText}>
            <span>Create a room</span>
            <span className={settingsUi.rowDetail}>You’ll be the host.</span>
          </span>
          <button
            type="button"
            className={settingsUi.primaryButton}
            disabled={!signedIn || busy}
            onClick={() => {
              clearError();
              void createRoom(title, mode);
            }}
          >
            {busy ? 'Creating…' : 'Create'}
          </button>
        </div>
      </section>

      <h2 className={settingsUi.sectionHeader}>Join a Room</h2>
      <section className={settingsUi.group}>
        <form
          className={settingsUi.controlRow}
          onSubmit={(e) => {
            e.preventDefault();
            if (!parsedCode) return;
            clearError();
            void joinRoom(code);
          }}
        >
          <span>Join with a code or link</span>
          <span className="flex gap-2">
            <input
              className="w-[180px] flex-none rounded-[8px] border-0 bg-quaternary px-2.5 py-[5px] text-center type-body tracking-[0.08em] text-primary uppercase"
              value={code}
              placeholder="ABC123"
              aria-label="Jam code or invite link"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setCode(e.currentTarget.value)}
            />
            <button className={settingsUi.primaryButton} type="submit" disabled={!signedIn || busy || !parsedCode}>
              {busy ? 'Joining…' : 'Join'}
            </button>
          </span>
        </form>
      </section>
      <p className={settingsUi.footer}>Paste a code or an invite link like https://anxhify.anxhora.shop/ABC123.</p>
    </>
  );
}

/**
 * Keeps this browser's player on the room's song: when the room plays, pauses
 * or moves to the room's track (already in this queue), the local player
 * follows. The room carries only a song id, so a track this browser has never
 * seen cannot be started here — the listener can add it from the queue.
 */
function useJamPlayerSync(songId: string | null, isPlaying: boolean, connected: boolean) {
  useEffect(() => {
    if (!connected || !songId) return;
    const player = usePlayer.getState();
    const current = player.queue[player.index]?.track;
    if (current?.videoId !== songId) {
      const at = player.queue.findIndex((e) => e.track.videoId === songId);
      if (at >= 0) player.jumpTo(at);
      return;
    }
    const status = usePlayer.getState().status;
    if (isPlaying && status !== 'playing' && status !== 'buffering' && status !== 'loading') {
      usePlayer.getState().togglePlay();
    } else if (!isPlaying && (status === 'playing' || status === 'buffering')) {
      usePlayer.getState().togglePlay();
    }
  }, [connected, songId, isPlaying]);

  // After a (re)start, line the local player up with the room's position.
  useEffect(() => {
    if (!connected || !songId || !isPlaying) return;
    const timer = setTimeout(() => {
      const s = useJam.getState();
      const player = usePlayer.getState();
      if (!s.isPlaying || player.queue[player.index]?.track.videoId !== s.songId) return;
      const liveSec = jamLivePositionMs(s) / 1000;
      if (liveSec > 3) player.seek(liveSec);
    }, 1500);
    return () => clearTimeout(timer);
  }, [connected, songId, isPlaying]);
}

function InRoom() {
  const room = useJam();
  const navigate = useNavigate();
  const session = useAnxhoraSession();
  const isHost = Boolean(room.viewerId && room.hostId === room.viewerId);
  const canControl = jamCanControl(room);
  const link = room.roomCode ? jamInviteLink(room.roomCode) : '';
  const people = room.members.length ? room.members : room.roster;
  const memberCount = people.length;
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState('');
  const chatEnd = useRef<HTMLDivElement>(null);

  useJamPlayerSync(room.songId, room.isPlaying, room.connected);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [room.chat.length]);

  const leaveRoom = async () => {
    await room.leave();
    navigate('/jam', { replace: true });
  };

  const endRoom = async () => {
    await room.endRoom();
    navigate('/jam', { replace: true });
  };

  const share = () => {
    if (!link) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator.share({ title: 'Join my Jam on ANXHIFY', text: `Join my Jam room ${room.roomCode}`, url: link }).catch(() => undefined);
    } else {
      void copyText(link, 'Invite link copied');
    }
  };

  return (
    <>
      <div className={invite}>
        <p className={inviteCodeClass}>{room.roomCode}</p>
        <p className={settingsUi.footer}>
          {room.connected ? 'Connected' : 'Connecting…'} · {memberCount} {memberCount === 1 ? 'listener' : 'listeners'}
          {room.title ? ` · ${room.title}` : ''}
        </p>
        <span className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-pill bg-quaternary px-3.5 py-1.5 type-callout-emphasized"
            onClick={() => void copyText(link, 'Invite link copied').then((ok) => ok && setCopied(true))}
            title={link}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy Invite Link'}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-pill bg-quaternary px-3.5 py-1.5 type-callout-emphasized"
            onClick={share}
            title="Share the invite link"
          >
            <Share2 size={15} />
            Share
          </button>
        </span>
      </div>

      <h2 className={settingsUi.sectionHeader}>
        <span className="inline-flex items-center gap-1.5">
          <Users size={14} /> In the room · {memberCount}
        </span>
      </h2>
      <section className={settingsUi.group}>
        {people.length === 0 && (
          <div className={settingsUi.row}>
            <span className={settingsUi.rowDetail}>Waiting for listeners…</span>
          </div>
        )}
        {people.map((m) => (
          <div key={m.userId} className={settingsUi.integrationPlain}>
            <span className={settingsUi.integrationName}>
              {m.displayName ?? 'Listener'}
              {m.userId === room.viewerId && <span className="text-secondary"> (you)</span>}
            </span>
            <span className={settingsUi.value}>
              {m.userId === room.hostId && <Crown size={14} aria-label="Host" />}
              {isHost && m.userId !== room.viewerId && (
                <button className={settingsUi.inlineButton} onClick={() => void room.kick(m.userId)} title="Remove from the room">
                  <UserMinus size={13} />
                </button>
              )}
            </span>
          </div>
        ))}
      </section>

      <h2 className={settingsUi.sectionHeader}>Playback</h2>
      <section className={settingsUi.group}>
        <div className={settingsUi.row}>
          <span className={settingsUi.rowText}>
            <span>{room.isPlaying ? 'Playing' : 'Paused'}</span>
            <span className={settingsUi.rowDetail}>
              {room.songId ? `Track ${room.songId}` : 'Nothing playing yet'}
              {room.queue.length > 0 ? ` · ${room.queue.length} in the queue` : ''}
            </span>
          </span>
          {canControl && (
            <button
              type="button"
              className={settingsUi.inlineButton}
              onClick={() => room.setPlaying(!room.isPlaying)}
              title={room.isPlaying ? 'Pause in the room' : 'Play in the room'}
            >
              <span className="inline-flex items-center gap-1.5">
                {room.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                {room.isPlaying ? 'Pause' : 'Play'}
              </span>
            </button>
          )}
        </div>
        {isHost && (
          <Toggle
            label="Only I control the music"
            detail="Others can listen but not play, pause or change the queue."
            checked={room.controlMode === JAM_CONTROL_OWNER}
            onChange={(on) => void room.setControlMode(on ? JAM_CONTROL_OWNER : JAM_CONTROL_EVERYONE)}
          />
        )}
      </section>
      {!canControl && <p className={settingsUi.footer}>The host controls playback in this room. You can still listen along.</p>}

      <h2 className={settingsUi.sectionHeader}>Chat</h2>
      <section className={settingsUi.group}>
        <div className="max-h-[260px] overflow-y-auto px-4 py-2">
          {room.chat.length === 0 && <p className="py-2 type-callout text-secondary">No messages yet.</p>}
          {room.chat.map((line) => (
            <p key={line.id} className="py-1 type-body text-primary">
              <span className="type-body-emphasized">{line.mine ? 'You' : (line.senderName ?? 'Listener')}</span>
              <span className="text-secondary"> · </span>
              {line.text}
            </p>
          ))}
          <div ref={chatEnd} />
        </div>
        <form
          className={settingsUi.controlRow}
          onSubmit={(e) => {
            e.preventDefault();
            const body = draft.trim();
            if (!body) return;
            setDraft('');
            void room.sendChat(body);
          }}
        >
          <input
            className={settingsUi.inputWide}
            placeholder="Say something"
            value={draft}
            maxLength={500}
            aria-label="Chat message"
            onChange={(e) => setDraft(e.currentTarget.value)}
          />
          <button className={settingsUi.primaryButton} type="submit" disabled={!draft.trim()}>
            <span className="inline-flex items-center gap-1.5">
              <Send size={13} />
              Send
            </span>
          </button>
        </form>
      </section>

      <div className="mx-4 mt-6 flex flex-wrap items-center gap-4">
        <button type="button" className="inline-flex items-center gap-1.5 type-body-emphasized text-red" onClick={() => void leaveRoom()}>
          <LogOut size={15} />
          Leave Jam
        </button>
        {isHost && (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 type-body-emphasized text-secondary hover:text-red"
            onClick={() => void endRoom()}
          >
            <Square size={14} />
            End Room for Everyone
          </button>
        )}
      </div>
      {!session && <p className={settingsUi.footer}>Your ANXHORA ID session ended — sign in again from Settings to keep hosting.</p>}
    </>
  );
}
