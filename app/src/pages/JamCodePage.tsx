import { Navigate, useParams } from 'react-router';
import { looksLikeInviteCode } from '@/jam/protocol';
import NotFoundPage from './NotFoundPage';

/**
 * A bare Jam room code as the path — https://anxhify.anxhora.shop/ABC123.
 * Server codes carry a digit, so an ordinary unknown word (/artist, /spotfy)
 * is a 404 rather than a Jam invite; explicit /jam/<CODE> links are unchanged.
 */
export default function JamCodePage() {
  const { code } = useParams();
  if (!looksLikeInviteCode(code ?? '')) return <NotFoundPage />;
  return <Navigate to={`/jam/${(code ?? '').trim().toUpperCase()}`} replace />;
}
