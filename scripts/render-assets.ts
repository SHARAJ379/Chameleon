/** Draws the icons, the README mascot and the social card from the app's own components. */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type * as MarkModule from '../src/ui/mascot/mark.tsx';
import type * as MascotModule from '../src/ui/mascot/mascot.tsx';

const INK = '#10231b';
/** The format colors from src/index.css as hex, since not every SVG viewer reads oklch(). */
const SKIN = { jpg: '#fab13f', png: '#52c3f0', webp: '#5bd47d', avif: '#f681b8' };

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [react()],
});
const { Mascot } = (await vite.ssrLoadModule('/src/ui/mascot/mascot.tsx')) as typeof MascotModule;
const { Mark } = (await vite.ssrLoadModule('/src/ui/mascot/mark.tsx')) as typeof MarkModule;

const mark = renderToStaticMarkup(createElement(Mark, { color: SKIN.webp }));
writeFileSync('public/favicon.svg', `${mark}\n`);
writeFileSync('docs/assets/mascot.svg', `${animatedMascot()}\n`);

const browser = await chromium.launch();
await shoot('public/icons/icon-192.png', 192, 192, icon({ corners: '36% 9%', size: '76%' }));
await shoot('public/icons/icon-512.png', 512, 512, icon({ corners: '36% 9%', size: '76%' }));
// Launchers crop these two themselves, so the color runs to the edge and the mark stays central.
await shoot('public/icons/maskable-512.png', 512, 512, icon({ corners: '0', size: '60%' }));
await shoot('public/icons/apple-touch-icon.png', 180, 180, icon({ corners: '0', size: '72%' }));
await shoot('.github/social-preview.png', 1280, 640, socialCard());
// The copy the site serves for link previews.
copyFileSync('.github/social-preview.png', 'public/social-preview.png');
await browser.close();
await vite.close();

async function shoot(path: string, width: number, height: number, html: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, omitBackground: true });
  await page.close();
  console.log(`Wrote ${path}`);
}

function icon({ corners, size }: { corners: string; size: string }): string {
  return `<style>
    body { margin: 0; }
    div { height: 100vh; display: grid; place-items: center; background: ${INK}; border-radius: ${corners}; }
    svg { width: ${size}; }
  </style><div>${mark}</div>`;
}

/** A standalone SVG for the README. GitHub shows it as an image, so its styles live inside it. */
function animatedMascot(): string {
  const { webp, png, avif, jpg } = SKIN;
  const steps = (property: string) =>
    `0%,20%,100%{${property}:${webp}}25%,45%{${property}:${png}}50%,70%{${property}:${avif}}75%,95%{${property}:${jpg}}`;
  const waves = [0, 1, 2, 3, 4, 5].map(
    (wave) => `[data-wave="${String(wave)}"]{animation-delay:${String(wave * 90)}ms}`,
  );
  const style = [
    `.skin-fill{fill:${webp}}.skin-line{stroke:${webp}}.branch{stroke:#7c6a4c}`,
    `@keyframes fill{${steps('fill')}}@keyframes line{${steps('stroke')}}`,
    '@media (prefers-reduced-motion:no-preference){',
    '.skin-fill{animation:fill 14s infinite}.skin-line{animation:line 14s infinite}',
    ...waves,
    '}',
  ].join('');
  return renderToStaticMarkup(createElement(Mascot)).replace('>', `><style>${style}</style>`);
}

/** The chameleon walks across four format bands and changes color in each one. */
function socialCard(): string {
  const bands = [
    { label: 'JPG', background: SKIN.jpg, body: SKIN.webp },
    { label: 'PNG', background: SKIN.png, body: SKIN.avif },
    { label: 'WebP', background: SKIN.webp, body: SKIN.jpg },
    { label: 'AVIF', background: SKIN.avif, body: SKIN.png },
  ];
  const width = 1280 / bands.length;
  const mascot = renderToStaticMarkup(createElement(Mascot, { longBranch: true }));
  const font = (file: string) =>
    readFileSync(`node_modules/@fontsource-variable/${file}`).toString('base64');

  return `<style>
    @font-face { font-family: Display; font-weight: 200 800; src: url(data:font/woff2;base64,${font('bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2')}); }
    @font-face { font-family: Text; font-weight: 400 700; src: url(data:font/woff2;base64,${font('instrument-sans/files/instrument-sans-latin-wght-normal.woff2')}); }
    body { margin: 0; color: ${INK}; }
    .band { position: absolute; top: 0; width: ${String(width)}px; height: 640px; overflow: hidden; }
    .band svg { position: absolute; top: 128px; width: 690px; overflow: visible; }
    .branch { stroke: ${INK}; }
    h1 { position: absolute; left: 60px; top: 44px; margin: 0; font: 800 172px/0.9 Display; letter-spacing: -0.03em; }
    .band b { position: absolute; left: 24px; bottom: 20px; font: 700 28px/1 Display; }
    p { position: absolute; left: 68px; top: 232px; width: 440px; margin: 0; font: 600 34px/1.2 Text; letter-spacing: -0.01em; }
  </style>
  ${bands
    .map(
      ({ label, background, body }, index) => `
        <div class="band band-${label}" style="left:${String(index * width)}px;background:${background}">
          <style>.band-${label} .skin-fill{fill:${body}} .band-${label} .skin-line{stroke:${body}}</style>
          <div style="position:absolute;left:${String(548 - index * width)}px">${mascot.replaceAll(/id="[^"]*"/g, `id="clip-${label}"`).replaceAll(/url\(#[^)]*\)/g, `url(#clip-${label})`)}</div>
          <b>${label}</b>
        </div>`,
    )
    .join('')}
  <h1>Chameleon</h1>
  <p>Convert your files without uploading them.</p>`;
}
