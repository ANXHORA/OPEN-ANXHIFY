import { Navigate, useParams } from 'react-router';
import { normalizeRoomCode } from '@/jam/protocol';
import NotFoundPage from './NotFoundPage';

/**
 * A bare Jam room code as the path — https://anxhify.anxhora.shop/ABC123.
 * Anything that is not a 6–8 character code is not a page.
 */
export default function JamCodePage() {
  const { code } = useParams();
  const normalized = normalizeRoomCode(code ?? '');
  if (!normalized) return <NotFoundPage />;
  return <Navigate to={`/jam/${normalized}`} replace />;
}
