import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export type Route = { status: 200; file: string } | { status: 307; to: string } | { status: 404 };

/**
 * How Cloudflare answers an address, with the settings in wrangler.jsonc: pages lose their `.html`
 * and their trailing slash, and anything that isn't a file is a real 404. Checked against
 * `wrangler dev` 4.177.
 */
export function routeFor(pathname: string, isFile: (path: string) => boolean): Route {
  if (pathname === '/') return { status: 200, file: '/index.html' };
  if (pathname === '/index.html') return { status: 307, to: '/' };
  if (isFile(pathname)) {
    return pathname.endsWith('.html')
      ? { status: 307, to: pathname.slice(0, -'.html'.length) }
      : { status: 200, file: pathname };
  }
  const page = pathname.replace(/\/$/, '');
  if (!isFile(`${page}.html`)) return { status: 404 };
  return page === pathname ? { status: 200, file: `${page}.html` } : { status: 307, to: page };
}

/** Makes `vite preview` answer like the real host, so the browser tests see what visitors do. */
export function previewRoutes(): Plugin {
  return {
    name: 'chameleon:preview-routes',
    configurePreviewServer(server) {
      const { root, build } = server.config;
      const folder = resolve(root, build.outDir);
      const at = (path: string) => join(folder, path);
      const isFile = (path: string) => existsSync(at(path)) && statSync(at(path)).isFile();
      server.middlewares.use((request, response, next) => {
        const { pathname, search } = new URL(request.url ?? '/', 'http://localhost');
        const route = routeFor(decodeURIComponent(pathname), isFile);
        if (route.status === 200) {
          request.url = route.file + search;
          next();
        } else if (route.status === 307) {
          response.writeHead(307, { Location: route.to + search }).end();
        } else {
          response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          response.end(readFileSync(at('404.html')));
        }
      });
    },
  };
}
