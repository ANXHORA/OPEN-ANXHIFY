import { Navigate, useParams } from 'react-router';

/**
 * The old room routes, kept as doors into Jam.
 *
 * There is one room system, on the Jam Supabase project, so the old settings
 * link (`/settings/listen-together`) opens Jam, and an old invite link
 * (`/invite/<CODE>`, `/party/<CODE>`, or the bare code shared) opens the Jam
 * room for that code. A `?server=` the old links carried is dropped: Jam has
 * one server.
 */
export default function PartyRedirect() {
  const { code } = useParams();
  const room = code?.trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return <Navigate to={room ? `/jam/${encodeURIComponent(room)}` : '/jam'} replace />;
}
