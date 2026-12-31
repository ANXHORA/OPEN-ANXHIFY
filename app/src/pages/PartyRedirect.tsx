import { Navigate, useParams } from 'react-router';

/**
 * The old Listen Together "party" routes, kept as doors into Jam.
 *
 * Listen Together is Jam now — one room system on the Jam Supabase project —
 * so the party's settings page (`/settings/listen-together`) opens Jam, and an
 * old invite link (`/invite/<CODE>`, `/party/<CODE>`, or the bare code the
 * party shared) opens the Jam room for that code. A `?server=` the old links
 * carried is dropped: Jam has one server.
 */
export default function PartyRedirect() {
  const { code } = useParams();
  const room = code?.trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return <Navigate to={room ? `/jam/${encodeURIComponent(room)}` : '/jam'} replace />;
}
