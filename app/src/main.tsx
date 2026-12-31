import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { routes } from '@/routes';
import { installNativeShell } from '@/anxhora/nativeShell';
import '@/styles/global.css';

const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

// In the iPhone app (Capacitor) deep links become routes: anxhify://auth/callback
// lands on /anxhora-auth. A no-op in a browser and in Electron.
void installNativeShell();

const router = createBrowserRouter(routes, { basename: basename || undefined });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
