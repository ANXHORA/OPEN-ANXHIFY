import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The web player's own version reads on the About page; it comes from this package.json.
function appVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };
    return pkg.version?.trim() || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

// The development extension's id, pinned by its manifest `key`
// (extension/dev-key/). Read at build time so the page can message it.
function devExtensionId(): string {
  try {
    return readFileSync(new URL('../extension/dev-key/extension-id.txt', import.meta.url), 'utf8').trim();
  } catch {
    return '';
  }
}

export default defineConfig(({ command, mode }) => {
  return {
    // Mounted under a path on the site when VITE_BASE is set (e.g. /web/).
    base: process.env.VITE_BASE || '/',
    plugins: [react(), tailwindcss()],
    define: {
      DEV_EXTENSION_ID: JSON.stringify(devExtensionId()),
      __APP_VERSION__: JSON.stringify(appVersion()),
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    // AutoMix's analysis worker (playback/automix): essentia.js's 2021-era
    // Emscripten glue breaks under dep pre-bundling, and the worker is a module.
    optimizeDeps: { exclude: ['essentia.js'] },
    worker: { format: 'es' },
    server: {
      // The extension's externally_connectable and DNR rules name this origin
      // exactly, so the port must not drift to 5174 when 5173 is busy.
      port: 5173,
      strictPort: true,
      // The QR sign-in calls its own origin's /api/device/* (functions/api/device/[[path]].ts
      // in production); in dev this server forwards those two calls to ANXHORA ID.
      // Jam's session exchange (functions/api/jam/session.ts in production; the API sends
      // no CORS headers, so the page asks its own origin). In dev this server forwards it.
      proxy: {
        '/api/device': { target: 'https://id.anxhora.shop', changeOrigin: true },
        '/api/jam': { target: 'https://api.anxhora.shop', changeOrigin: true, rewrite: (p) => p.replace(/^\/api\/jam/, '/v1/jam') },
      },
    },
  };
});
