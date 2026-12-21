import { createBrowserRouter, type RouteObject } from 'react-router';
import { CrashPage } from './crash-page.tsx';
import { HomePage } from './home-page.tsx';
import { Layout } from './layout.tsx';
import { NotFoundPage } from './not-found-page.tsx';
import { LOADERS } from './tool-loaders.ts';

/** Each tool is its own chunk, fetched when it is opened. The home page stays light. */
const toolRoutes: RouteObject[] = Object.entries(LOADERS).map(([path, load]) => ({
  path,
  lazy: async () => ({ Component: await load() }),
}));

export const router = createBrowserRouter([
  {
    Component: Layout,
    ErrorBoundary: CrashPage,
    children: [
      { index: true, Component: HomePage },
      ...toolRoutes,
      // A preset has its own address, which the list of presets links to.
      {
        path: 'presets/:id',
        lazy: async () => ({
          Component: (await import('./presets/preset-page.tsx')).PresetPage,
        }),
      },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
