import { create } from 'zustand';

/**
 * Whether the "Sign in with QR" dialog is up. A store rather than a prop
 * because it can be opened from places that have no common parent: the
 * ANXHORA ID card in Settings, the account button in the sidebar, and the
 * desktop tray (through desktopPlaybackSync).
 */
interface QrSignInState {
  open: boolean;
  openQrSignIn: () => void;
  closeQrSignIn: () => void;
}

export const useQrSignIn = create<QrSignInState>()((set) => ({
  open: false,
  openQrSignIn: () => set({ open: true }),
  closeQrSignIn: () => set({ open: false }),
}));

export function openQrSignIn(): void {
  useQrSignIn.getState().openQrSignIn();
}

export function closeQrSignIn(): void {
  useQrSignIn.getState().closeQrSignIn();
}
