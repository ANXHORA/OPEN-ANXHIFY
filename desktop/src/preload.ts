import { contextBridge, ipcRenderer } from 'electron';
import {
  BRIDGE_CHANNEL,
  errorResponse,
  isBridgeRequest,
  type BridgeEvent,
  type BridgeEventMessage,
} from '@anxhify/shared/bridge';

/**
 * The desktop app's half of the bridge's relay transport, the one the
 * Firefox extension's content script (extension/entrypoints/relay.content.ts)
 * provides: the page's window messages go to the main process over IPC, and
 * the answers and pushes come back as window messages. The page's own code
 * (detectExtension, relayBridge) is unchanged.
 *
 * It runs in an isolated world, so the page can't reach ipcRenderer.
 */

/**
 * Tells the site it's the desktop app (app/src/config.ts), so it doesn't
 * ask for the extension, and gives its Settings page the app's own settings
 * (app/src/desktop.ts).
 */
contextBridge.exposeInMainWorld('anxhifyDesktop', {
  platform: process.platform,
  deviceHeading: () => ipcRenderer.invoke('anxhify-desktop:device-heading'),
  /** ANXHORA ID sign-in by QR: the device endpoints, asked from the main process (no browser origin, no CORS). */
  anxhoraDevice: {
    start: (payload: unknown) => ipcRenderer.invoke('anxhora-device:start', payload),
    poll: (payload: unknown) => ipcRenderer.invoke('anxhora-device:poll', payload),
  },
  /** ANXHIFY Jam: the ANXHORA ID token to Jam data-project session exchange, done in the main process. */
  anxhoraJam: {
    session: (token: string) => ipcRenderer.invoke('anxhora-jam:session', token),
  },
  settings: {
    get: () => ipcRenderer.invoke('anxhify-desktop:settings'),
    set: (change: unknown) => ipcRenderer.invoke('anxhify-desktop:set-settings', change),
  },
  paths: {
    root: () => ipcRenderer.invoke('anxhify-app:get-root'),
  },
  downloads: {
    save: (name: string, extension: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('anxhify-downloads:save', name, extension, bytes),
    saveLyrics: (name: string, extension: string, content: string) =>
      ipcRenderer.invoke('anxhify-downloads:save-lyrics', name, extension, content),
    readLyrics: (path: string) => ipcRenderer.invoke('anxhify-downloads:read-lyrics', path),
    saveAnimatedArt: (name: string, extension: string, bytes: Uint8Array) =>
      ipcRenderer.invoke('anxhify-downloads:save-animated-art', name, extension, bytes),
    findAnimatedArt: (query: { songPath?: string | null; title?: string | null; artist?: string | null; album?: string | null }) =>
      ipcRenderer.invoke('anxhify-downloads:find-animated-art', query),
    exists: (path: string) => ipcRenderer.invoke('anxhify-downloads:exists', path),
    list: () => ipcRenderer.invoke('anxhify-downloads:list'),
    remove: (path: string) => ipcRenderer.invoke('anxhify-downloads:remove', path),
    reveal: (path: string | null) => ipcRenderer.invoke('anxhify-downloads:reveal', path),
  },
  config: {
    get: () => ipcRenderer.invoke('anxhify-config:get'),
    set: (patch: unknown) => ipcRenderer.invoke('anxhify-config:set', patch),
  },
  playback: {
    get: () => ipcRenderer.invoke('anxhify-playback:get'),
    set: (state: unknown) => ipcRenderer.invoke('anxhify-playback:set', state),
    saveNow: (state: unknown) => ipcRenderer.send('anxhify-playback:save-now', state),
    updateThumbar: (state: {
      hasTrack: boolean;
      playing: boolean;
      hasNext: boolean;
      shuffle: boolean;
      repeat: 'off' | 'all' | 'one';
    }) => ipcRenderer.send('anxhify-playback:thumbar', state),
    onThumbarAction: (callback: (action: 'toggleShuffle' | 'previous' | 'togglePlay' | 'next' | 'cycleRepeat') => void) => {
      const handler = (_event: unknown, action: 'toggleShuffle' | 'previous' | 'togglePlay' | 'next' | 'cycleRepeat') =>
        callback(action);
      ipcRenderer.on('anxhify-playback:thumbar-action', handler);
      return () => ipcRenderer.removeListener('anxhify-playback:thumbar-action', handler);
    },
    updateTray: (state: {
      hasTrack: boolean;
      playing: boolean;
      hasNext: boolean;
      shuffle: boolean;
      repeat: 'off' | 'all' | 'one';
      muted: boolean;
      canRate: boolean;
      canRadio?: boolean;
      radioActive?: boolean;
      liked: boolean;
      title: string | null;
      artist: string | null;
      artworkUrl: string | null;
    }) => ipcRenderer.send('anxhify-playback:tray', state),
    onTrayAction: (
      callback: (
        action:
          | 'togglePlay'
          | 'previous'
          | 'next'
          | 'toggleShuffle'
          | 'cycleRepeat'
          | 'repeatOff'
          | 'repeatAll'
          | 'repeatOne'
          | 'toggleMute'
          | 'toggleLike'
          | 'startRadio'
          | 'openArtist'
          | 'openSong'
          | 'signInQr',
      ) => void,
    ) => {
      const handler = (
        _event: unknown,
        action:
          | 'togglePlay'
          | 'previous'
          | 'next'
          | 'toggleShuffle'
          | 'cycleRepeat'
          | 'repeatOff'
          | 'repeatAll'
          | 'repeatOne'
          | 'toggleMute'
          | 'toggleLike'
          | 'startRadio'
          | 'openArtist'
          | 'openSong'
          | 'signInQr',
      ) => callback(action);
      ipcRenderer.on('anxhify-playback:tray-action', handler);
      return () => ipcRenderer.removeListener('anxhify-playback:tray-action', handler);
    },
    onTrayRpc: (
      callback: (request: { id: number; type: 'getPlaylists' } | { id: number; type: 'addToPlaylist'; playlistId: string }) => void,
    ) => {
      const handler = (
        _event: unknown,
        request: { id: number; type: 'getPlaylists' } | { id: number; type: 'addToPlaylist'; playlistId: string },
      ) => callback(request);
      ipcRenderer.on('anxhify-playback:tray-rpc', handler);
      return () => ipcRenderer.removeListener('anxhify-playback:tray-rpc', handler);
    },
    sendTrayRpcResult: (result: {
      id: number;
      ok: boolean;
      playlists?: { playlistId: string; title: string }[];
      error?: string;
    }) => ipcRenderer.send('anxhify-playback:tray-rpc-result', result),
  },
  connect: {
    snapshot: () => ipcRenderer.invoke('anxhify-connect:snapshot'),
    set: (change: unknown) => ipcRenderer.invoke('anxhify-connect:set', change),
    pair: (id: string) => ipcRenderer.invoke('anxhify-connect:pair', id),
    cancelPairing: () => ipcRenderer.invoke('anxhify-connect:cancel-pairing'),
    forget: (id: string) => ipcRenderer.invoke('anxhify-connect:forget', id),
    rescan: () => ipcRenderer.invoke('anxhify-connect:rescan'),
    send: (id: string, message: unknown) => ipcRenderer.invoke('anxhify-connect:send', id, message),
    onEvent: (callback: (event: unknown) => void) => {
      const handler = (_event: unknown, value: unknown) => callback(value);
      ipcRenderer.on('anxhify-connect:event', handler);
      return () => ipcRenderer.removeListener('anxhify-connect:event', handler);
    },
  },
  updates: {
    snapshot: () => ipcRenderer.invoke('anxhify-update:snapshot'),
    check: () => ipcRenderer.invoke('anxhify-update:check'),
    download: () => ipcRenderer.invoke('anxhify-update:download'),
    cancel: () => ipcRenderer.invoke('anxhify-update:cancel'),
    install: () => ipcRenderer.invoke('anxhify-update:install'),
    openRelease: () => ipcRenderer.invoke('anxhify-update:open-release'),
    notes: () => ipcRenderer.invoke('anxhify-update:notes'),
    onChange: (callback: (snapshot: unknown) => void) => {
      const handler = (_event: unknown, value: unknown) => callback(value);
      ipcRenderer.on('anxhify-update:event', handler);
      return () => ipcRenderer.removeListener('anxhify-update:event', handler);
    },
  },
  windowControls: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    // macOS only: its native traffic lights, hidden while the full-screen player covers the window.
    setVisible: (on: boolean) => ipcRenderer.send('window:set-buttons-visible', on),
  },
  window: {
    state: () => ipcRenderer.invoke('anxhify-window:state'),
    setFullScreen: (on: boolean) => ipcRenderer.invoke('anxhify-window:set-fullscreen', on),
    onStateChange: (callback: (state: { maximized: boolean; fullscreen: boolean }) => void) => {
      const handler = (_event: unknown, value: { maximized: boolean; fullscreen: boolean }) => callback(value);
      ipcRenderer.on('anxhify-desktop:window-state', handler);
      return () => ipcRenderer.removeListener('anxhify-desktop:window-state', handler);
    },
  },
  openExternal: (url: string) => ipcRenderer.send('anxhify-desktop:open-external', url),
  // Bit-Perfect (WASAPI Exclusive) is Windows-only: elsewhere the page sees no bridge and keeps shared output.
  exclusiveAudio: process.platform !== 'win32' ? undefined : {
    supported: () => ipcRenderer.invoke('anxhify-exclusive:supported'),
    capabilities: () => ipcRenderer.invoke('anxhify-exclusive:capabilities'),
    listDevices: () => ipcRenderer.invoke('anxhify-exclusive:devices'),
    state: () => ipcRenderer.invoke('anxhify-exclusive:state'),
    start: (options: unknown) => ipcRenderer.invoke('anxhify-exclusive:start', options),
    pause: () => ipcRenderer.invoke('anxhify-exclusive:pause'),
    resume: () => ipcRenderer.invoke('anxhify-exclusive:resume'),
    seek: (sec: number) => ipcRenderer.invoke('anxhify-exclusive:seek', sec),
    stop: () => ipcRenderer.invoke('anxhify-exclusive:stop'),
    onStateChange: (callback: (state: unknown) => void) => {
      const handler = (_event: unknown, state: unknown) => callback(state);
      ipcRenderer.on('anxhify-exclusive:state', handler);
      return () => ipcRenderer.removeListener('anxhify-exclusive:state', handler);
    },
  },
});

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window || event.origin !== location.origin) return;
  if (!isBridgeRequest(event.data)) return;
  const request = event.data;
  ipcRenderer
    .invoke('anxhify-bridge:call', request)
    .then((response: unknown) => {
      if (response) window.postMessage(response, location.origin);
    })
    .catch((error: unknown) => window.postMessage(errorResponse(request.id, 'internal', String(error)), location.origin));
});

ipcRenderer.on('anxhify-bridge:event', (_event, payload: BridgeEvent) => {
  const message: BridgeEventMessage = { channel: BRIDGE_CHANNEL, direction: 'event', payload };
  window.postMessage(message, location.origin);
});
