import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The iPhone app is a Capacitor shell around the same web player the Electron
 * desktop wraps: `pnpm build` here, then `pnpm exec cap sync ios`, then archive
 * in Xcode (see ios/README.md). The project lives in ios/ and is committed.
 */
const config: CapacitorConfig = {
  appId: 'com.anxhora.anxhify',
  appName: 'ANXHIFY',
  webDir: 'dist',
  // The player is black at its edges; the window behind the web view is black too.
  backgroundColor: '#000000',
  server: {
    // Same-origin storage and fetch behaviour as the site; the Capacitor default.
    androidScheme: 'https',
    // Hosts the web view may load itself instead of handing to Safari. The player
    // itself runs on capacitor://localhost; these are the ANXHORA pages it is
    // allowed to visit in place (ANXHORA ID, the API, Supabase, Google sign-in).
    // Anything else opens in the system browser. (ANXHORA ID sign-in itself opens
    // in Safari - see app/src/anxhora/session.ts - because only Safari follows the
    // anxhify://auth/callback redirect back into the app.)
    allowNavigation: [
      'anxhify.anxhora.shop',
      'id.anxhora.shop',
      'api.anxhora.shop',
      '*.anxhora.shop',
      '*.supabase.co',
      'accounts.google.com',
    ],
  },
  ios: {
    // Keeps the web view clear of the notch, the Dynamic Island and the home
    // indicator (index.html already sets viewport-fit=cover).
    contentInset: 'always',
    backgroundColor: '#000000',
    // The scheme the web view is served from on iOS (Capacitor's default).
    scheme: 'capacitor',
  },
  plugins: {
    StatusBar: {
      // Light text on the black player chrome (Capacitor names styles by background).
      style: 'DARK',
      backgroundColor: '#000000',
      overlaysWebView: false,
    },
    SplashScreen: {
      // LaunchScreen.storyboard is black with the monogram; the plugin hides it
      // as soon as the web view has painted its first frame.
      backgroundColor: '#000000',
      launchAutoHide: true,
      launchShowDuration: 600,
      launchFadeOutDuration: 200,
      showSpinner: false,
    },
  },
};

export default config;
