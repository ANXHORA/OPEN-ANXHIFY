import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogButton } from '@/components/Dialog';
import { applyAnxhoraAccount, connectYoutubeLibrary } from '@/anxhora/applyAccount';
import { pollDeviceSignIn, startDeviceSignIn, type DeviceStartInfo, type DeviceTokens } from '@/anxhora/device';
import { encodeQr, qrSvgPath, qrViewBoxSize } from '@/anxhora/qr';
import { useQrSignIn } from '@/anxhora/qrSignIn';
import { setAnxhoraSession } from '@/anxhora/session';
import { toast } from '@/state/toast';

/** The QR itself: one path on a white square, with the quiet zone the scanners need. */
function QrCode({ text, size = 200 }: { text: string; size?: number }) {
  const { path, viewBox } = useMemo(() => {
    const matrix = encodeQr(text, 'M');
    return { path: qrSvgPath(matrix), viewBox: qrViewBoxSize(matrix) };
  }, [text]);
  return (
    <div className="self-center rounded-[14px] bg-white p-2 shadow-[0_1px_6px_rgb(0_0_0/0.18)]">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${viewBox} ${viewBox}`}
        role="img"
        aria-label="QR code for ANXHORA ID sign-in"
        shapeRendering="crispEdges"
        className="block"
      >
        <rect width={viewBox} height={viewBox} fill="#fff" />
        <path d={path} fill="#000" />
      </svg>
    </div>
  );
}

type Phase = 'starting' | 'waiting' | 'applying' | 'denied' | 'expired' | 'consumed' | 'network' | 'error';

/** Mounted only while the dialog is open, so every opening starts a fresh code. */
function QrSignInBody({ onClose }: { onClose: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>('starting');
  const [start, setStart] = useState<DeviceStartInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (info: DeviceStartInfo, waitSec: number, deadline: number) => {
      if (cancelled) return;
      timer = setTimeout(() => void poll(info, deadline), Math.max(1, waitSec) * 1000);
    };

    /** The phone approved: keep the session exactly as the browser hand-off does, then apply the account. */
    const finish = async (tokens: DeviceTokens) => {
      setPhase('applying');
      const session = {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: Date.now() + tokens.expiresIn * 1000,
      };
      setAnxhoraSession(session);
      const applied = await applyAnxhoraAccount(session);
      const youtube = await connectYoutubeLibrary();
      if (cancelled) return;
      const notes = [applied.synced ? 'Signed in with ANXHORA ID' : 'Signed in, but your settings could not be synced'];
      if (applied.applied.length) notes.push(`${applied.applied.length} setting${applied.applied.length === 1 ? '' : 's'} applied`);
      if (youtube === 'opened') notes.push('finish signing in to Google to bring your YouTube library in');
      else if (youtube === 'unavailable') notes.push('install the ANXHIFY extension to bring your YouTube library in');
      toast(notes.join(' · '), undefined, 6000);
      onClose();
    };

    const poll = async (info: DeviceStartInfo, deadline: number) => {
      if (cancelled) return;
      if (Date.now() >= deadline) {
        setPhase('expired');
        return;
      }
      const result = await pollDeviceSignIn(info.deviceCode);
      if (cancelled) return;
      switch (result.state) {
        case 'pending':
          schedule(info, result.interval, deadline);
          break;
        case 'slow_down':
          schedule(info, result.interval, deadline);
          break;
        case 'approved':
          await finish(result.tokens);
          break;
        case 'denied':
          setPhase('denied');
          break;
        case 'expired':
          setPhase('expired');
          break;
        case 'consumed':
          setPhase('consumed');
          break;
        case 'network':
          setMessage(result.message);
          setPhase('network');
          break;
        case 'error':
          setMessage(result.message);
          setPhase('error');
          break;
      }
    };

    const run = async () => {
      setPhase('starting');
      setMessage(null);
      setStart(null);
      const started = await startDeviceSignIn();
      if (cancelled) return;
      if (started.state !== 'started') {
        setMessage(started.message);
        setPhase(started.state === 'network' ? 'network' : 'error');
        return;
      }
      setStart(started.info);
      setPhase('waiting');
      schedule(started.info, started.info.interval, Date.now() + started.info.expiresIn * 1000);
    };

    void run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [attempt, onClose]);

  const waiting = phase === 'waiting' || phase === 'starting' || phase === 'applying';
  const canRetry = phase === 'denied' || phase === 'expired' || phase === 'consumed' || phase === 'network' || phase === 'error';

  const status = (() => {
    switch (phase) {
      case 'starting':
        return 'Getting a code…';
      case 'waiting':
        return 'Waiting for your phone…';
      case 'applying':
        return 'Signed in. Applying your settings…';
      case 'denied':
        return 'The sign-in was denied on the phone.';
      case 'expired':
        return 'This code has expired.';
      case 'consumed':
        return 'This code was already used.';
      case 'network':
        return message ? `Couldn’t reach ANXHORA ID: ${message}` : 'Couldn’t reach ANXHORA ID.';
      case 'error':
        return message ?? 'ANXHORA ID could not start the sign-in.';
    }
  })();

  return (
    <Dialog
      title="Sign in with ANXHORA ID"
      description={
        phase === 'waiting' ? (
          <span>
            Open the camera on your phone and scan this code, or go to <span className="text-primary">id.anxhora.shop/mytv</span> and
            enter the code below.
          </span>
        ) : (
          <span>{status}</span>
        )
      }
      onClose={onClose}
      actions={
        <>
          {canRetry && <DialogButton onClick={() => setAttempt((n) => n + 1)}>Retry</DialogButton>}
          <DialogButton tone="primary" onClick={onClose} autoFocus={canRetry}>
            Cancel
          </DialogButton>
        </>
      }
    >
      {phase === 'waiting' && start ? (
        <div className="flex flex-col gap-3">
          <QrCode text={start.verificationUriComplete} />
          <p className="text-center font-mono text-[26px] font-semibold tracking-[0.18em] text-primary" aria-label={`Code ${start.userCode}`}>
            {start.userCode}
          </p>
          <p className="text-center type-callout text-secondary">Waiting for your phone…</p>
        </div>
      ) : waiting ? (
        <p className="py-6 text-center type-body text-secondary">{status}</p>
      ) : (
        <p className="py-2 type-body text-secondary">{status}</p>
      )}
    </Dialog>
  );
}

/** The PC's "Sign in with QR" dialog: the QR, the code, and the wait for the phone. */
export function QrSignInDialog() {
  const open = useQrSignIn((s) => s.open);
  const close = useQrSignIn((s) => s.closeQrSignIn);
  if (!open) return null;
  return <QrSignInBody onClose={close} />;
}
