import { contextBridge, ipcRenderer } from 'electron';

export type TrayPopupAction =
  | 'togglePlay'
  | 'previous'
  | 'next'
  | 'toggleShuffle'
  | 'cycleRepeat'
  | 'toggleMute'
  | 'toggleLike'
  | 'startRadio'
  | 'openArtist'
  | 'openSong'
  | 'signInQr'
  | 'show'
  | 'hide'
  | 'quit';

contextBridge.exposeInMainWorld('anxhifyTray', {
  getState: () => ipcRenderer.invoke('anxhify-tray:get-state'),
  onState: (callback: (state: unknown) => void) => {
    const handler = (_event: unknown, state: unknown) => callback(state);
    ipcRenderer.on('anxhify-tray:state', handler);
    return () => ipcRenderer.removeListener('anxhify-tray:state', handler);
  },
  onReset: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('anxhify-tray:reset', handler);
    return () => ipcRenderer.removeListener('anxhify-tray:reset', handler);
  },
  getPlaylists: () => ipcRenderer.invoke('anxhify-tray:get-playlists'),
  addToPlaylist: (playlistId: string) => ipcRenderer.invoke('anxhify-tray:add-to-playlist', playlistId),
  sendAction: (action: TrayPopupAction) => ipcRenderer.send('anxhify-tray:action', action),
  resize: (height: number) => ipcRenderer.send('anxhify-tray:resize', height),
  dismiss: () => ipcRenderer.send('anxhify-tray:dismiss'),
});
