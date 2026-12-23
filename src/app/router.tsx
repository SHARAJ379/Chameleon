import { createBrowserRouter, type RouteObject } from 'react-router';
import { CrashPage } from './crash-page.tsx';
import { HomePage } from './home-page.tsx';
import { Layout } from './layout.tsx';
import { NotFoundPage } from './not-found-page.tsx';
import { part } from './part.ts';
import { LOADERS } from './tool-loaders.ts';

function Loading() {
  return (
    <p role="status" className="p-8 text-lg">
      Loading…
    </p>
  );
}

/** Each tool is its own chunk, fetched when it is opened. The home page stays light. */
const toolRoutes: RouteObject[] = Object.entries(LOADERS).map(([path, load]) => ({
  path,
  lazy: async () => ({ Component: await part(load()) }),
}));

export const router = createBrowserRouter([
  {
    Component: Layout,
    ErrorBoundary: CrashPage,
    // Shown while the page for a tool's address is fetched on a first visit.
    HydrateFallback: Loading,
    children: [
      { index: true, Component: HomePage },
      ...toolRoutes,
      // A preset has its own address, which the list of presets links to.
      {
        path: 'presets/:id',
        lazy: async () => ({
          Component: (await part(import('./presets/preset-page.tsx'))).PresetPage,
        }),
      },
      {
        path: 'privacy',
        lazy: async () => ({ Component: (await part(import('./privacy-page.tsx'))).PrivacyPage }),
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
