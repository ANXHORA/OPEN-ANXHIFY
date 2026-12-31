import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { applyAnxhoraAccount, connectYoutubeLibrary } from '@/anxhora/applyAccount';
import { setAnxhoraSession } from '@/anxhora/session';

/** Landing page for the ANXHORA ID hand-off: ?access_token=…&refresh_token=…&expires_in=…&state=… */
export default function AnxhoraAuthPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const applied = useRef(false);

  useEffect(() => {
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') ?? '';
    const expiresIn = Number(params.get('expires_in') ?? '3600');
    const state = params.get('state') ?? '/';

    if (accessToken && !applied.current) {
      applied.current = true;
      const session = {
        accessToken,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
      };
      setAnxhoraSession(session);
      // The same follow-up the QR sign-in does: the account's settings document is
      // pulled, merged and applied, then the YouTube library is connected if needed.
      void applyAnxhoraAccount(session)
        .then(() => connectYoutubeLibrary())
        .catch(() => undefined);
    }
    const target = state.startsWith('/') ? state : '/';
    navigate(target, { replace: true });
  }, [params, navigate]);

  return (
    <div className="flex h-screen items-center justify-center text-sm opacity-70">
      Signing in with ANXHORA ID…
    </div>
  );
}
