import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pdfAssets } from './build/pdf-assets.ts';
import { fontPreload } from './build/font-preload.ts';
import { previewHeaders } from './build/cloudflare-headers.ts';
import { previewRoutes } from './build/cloudflare-routes.ts';
import { withIntegrity } from './build/integrity.ts';
import { seo } from './build/seo.ts';
import { version } from './build/version.ts';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Ships the license notices with the app, as the licenses require. */
const thirdPartyLicenses: Plugin = {
  name: 'chameleon:third-party-licenses',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'THIRD_PARTY_LICENSES.txt',
      source: readFileSync(fromRoot('./THIRD_PARTY_LICENSES')),
    });
  },
};

export default defineConfig({
  resolve: { alias: { '@': fromRoot('./src') } },
  build: {
    // The CSP has no `data:` source, so small fonts and images must stay separate files.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  // The conversion worker must stay a single file: WebKit doesn't serve a worker's imports from the
  // offline copy. That includes the small JavaScript half of libheif; its WebAssembly is separate.
  plugins: [
    react(),
    tailwindcss(),
    fontPreload(),
    seo(fromRoot('./src/presets')),
    previewHeaders(fromRoot('./public/_headers')),
    previewRoutes(),
    thirdPartyLicenses,
    version(),
    pdfAssets(fromRoot('./node_modules/pdfjs-dist')),
    VitePWA({
      // Ask before updating: reloading on its own would throw away files someone is working on.
      registerType: 'prompt',
      injectRegister: false,
      // The patterns below already find the icons.
      includeManifestIcons: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,txt,wasm,zip}'],
        // Only search engines and link previews use these. Offline, index.html serves every address.
        globIgnores: ['social-preview.png', 'robots.txt', '!(index).html', 'presets/*.html'],
        // The AVIF encoder is 3.5 MB, over the default. Every codec is saved, to work offline.
        maximumFileSizeToCacheInBytes: 5_000_000,
        cleanupOutdatedCaches: true,
        manifestTransforms: [withIntegrity(fromRoot('./dist'))],
        // Lets the first visit use the offline copy too, without a reload.
        clientsClaim: true,
      },
      manifest: {
        id: '/',
        name: 'Chameleon: the private file converter',
        short_name: 'Chameleon',
        description:
          'Free, open-source image and PDF tools that run 100% in your browser. No signup, no uploads, no tracking.',
        categories: ['utilities', 'productivity'],
        background_color: '#10231b',
        theme_color: '#10231b',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
});
