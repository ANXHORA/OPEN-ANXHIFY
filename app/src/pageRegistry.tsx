import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { matchPath } from 'react-router';
import { prefetchPageData } from '@/data/music/queries';
import {
  AlbumSkeleton,
  ArtistSkeleton,
  HomeSkeleton,
  NewSkeleton,
  PlainSkeleton,
  PlaylistSkeleton,
  SearchSkeleton,
} from '@/skeletons/PageSkeletons';

type PageModule = { default: ComponentType };

interface PageRoute {
  path: string;
  load: () => Promise<PageModule>;
  skeleton: ReactNode;
}

/**
 * Every page, lazy-loaded behind its own skeleton (prompt §3). `load` is kept
 * so links can warm a route's chunk on hover or focus, before the click.
 */
export const pages: PageRoute[] = [
  { path: '/home', load: () => import('@/pages/HomePage'), skeleton: <HomeSkeleton /> },
  { path: '/new', load: () => import('@/pages/NewPage'), skeleton: <NewSkeleton /> },
  { path: '/search', load: () => import('@/pages/SearchPage'), skeleton: <SearchSkeleton /> },
  { path: '/album/:id', load: () => import('@/pages/AlbumPage'), skeleton: <AlbumSkeleton /> },
  { path: '/song/:id', load: () => import('@/pages/SongPage'), skeleton: <PlainSkeleton /> },
  { path: '/artist/:id', load: () => import('@/pages/ArtistPage'), skeleton: <ArtistSkeleton /> },
  { path: '/playlist/:id', load: () => import('@/pages/PlaylistPage'), skeleton: <PlaylistSkeleton /> },
  { path: '/browse/:id', load: () => import('@/pages/BrowsePage'), skeleton: <PlainSkeleton /> },
  { path: '/library/:section', load: () => import('@/pages/LibraryPage'), skeleton: <PlainSkeleton /> },
  { path: '/downloads', load: () => import('@/pages/DownloadsPage'), skeleton: <AlbumSkeleton /> },
  { path: '/spotify', load: () => import('@/pages/SpotifyPage'), skeleton: <PlainSkeleton /> },
  { path: '/spotify/playlist/:id', load: () => import('@/pages/SpotifyPlaylistPage'), skeleton: <PlaylistSkeleton /> },
  { path: '/settings', load: () => import('@/pages/SettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/account', load: () => import('@/pages/AccountSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/downloads', load: () => import('@/pages/DownloadsSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/playback', load: () => import('@/pages/PlaybackSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/content', load: () => import('@/pages/ContentSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/appearance', load: () => import('@/pages/AppearanceSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/desktop', load: () => import('@/pages/DesktopSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/addons', load: () => import('@/pages/AddonsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/discord', load: () => import('@/pages/DiscordSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/connect', load: () => import('@/pages/ConnectSettingsPage'), skeleton: <PlainSkeleton /> },
  // Jam's own settings page, and the old settings link kept as a door into it.
  { path: '/settings/jam', load: () => import('@/pages/JamPage'), skeleton: <PlainSkeleton /> },
  { path: '/settings/listen-together', load: () => import('@/pages/PartyRedirect'), skeleton: <PlainSkeleton /> },
  { path: '/settings/lyrics-translation', load: () => import('@/pages/LyricsTranslationSettingsPage'), skeleton: <PlainSkeleton /> },
  { path: '/jam', load: () => import('@/pages/JamPage'), skeleton: <PlainSkeleton /> },
  { path: '/jam/:code', load: () => import('@/pages/JamPage'), skeleton: <PlainSkeleton /> },
  { path: '/about', load: () => import('@/pages/AboutPage'), skeleton: <PlainSkeleton /> },
  // Old invite links (/invite/<CODE>, /party/<CODE>) open the Jam room.
  { path: '/invite/:code', load: () => import('@/pages/PartyRedirect'), skeleton: <PlainSkeleton /> },
  { path: '/party', load: () => import('@/pages/PartyRedirect'), skeleton: <PlainSkeleton /> },
  { path: '/party/:code', load: () => import('@/pages/PartyRedirect'), skeleton: <PlainSkeleton /> },
  { path: '/extension', load: () => import('@/pages/ExtensionPage'), skeleton: <PlainSkeleton /> },
  { path: '/anxhora-auth', load: () => import('@/pages/AnxhoraAuthPage'), skeleton: <PlainSkeleton /> },
  { path: '/debug', load: () => import('@/pages/DebugPage'), skeleton: <PlainSkeleton /> },
  // A bare six-character Jam room code, e.g. https://anxhify.anxhora.shop/ABC123.
  { path: '/:code', load: () => import('@/pages/JamCodePage'), skeleton: <PlainSkeleton /> },
];

export const notFound: PageRoute = { path: '*', load: () => import('@/pages/NotFoundPage'), skeleton: <PlainSkeleton /> };

export function pageElement({ load, skeleton }: PageRoute) {
  const Page = lazy(load);
  return (
    <Suspense fallback={skeleton}>
      <Page />
    </Suspense>
  );
}

/** Warms the chunk, and the first query, for whatever page `href` leads to. Safe to call repeatedly. */
export function preloadRoute(href: string): void {
  const pathname = href.split(/[?#]/)[0] ?? href;
  const page = pages.find((p) => matchPath(p.path, pathname));
  void page?.load().catch(() => {
    // A failed prefetch is retried by the real navigation.
  });
  prefetchPageData(pathname);
}
