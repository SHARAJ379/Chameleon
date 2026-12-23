/** Draws the icons, the README mascot and the social card from the app's own components. */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type * as MarkModule from '../src/ui/mascot/mark.tsx';
import type * as PipModule from '../src/ui/mascot/pip.tsx';

const INK = '#10231b';
/** The format colors from src/index.css as hex, since not every SVG viewer reads oklch(). */
const SKIN = { jpg: '#fab13f', png: '#52c3f0', webp: '#5bd47d', avif: '#f681b8' };

/** Which shade each part of Pip has, as in src/index.css. */
const PARTS = [
  ['.pip-skin', 'fill', 'skin'],
  ['.pip-dark', 'fill', 'dark'],
  ['.pip-light', 'fill', 'light'],
  ['.pip-line', 'fill', 'line'],
  ['.pip-skin-line', 'stroke', 'skin'],
  ['.pip-dark-line', 'stroke', 'dark'],
] as const;
const LINE = '.pip-line{transform-box:fill-box;transform-origin:0 0}';

const vite = await createServer({
  configFile: false,
  resolve: { alias: { '@': `${process.cwd()}/src` } },
  appType: 'custom',
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [react()],
});
const { Pip } = (await vite.ssrLoadModule('/src/ui/mascot/pip.tsx')) as typeof PipModule;
const { Mark } = (await vite.ssrLoadModule('/src/ui/mascot/mark.tsx')) as typeof MarkModule;

const browser = await chromium.launch();
const shades = await mixShades();
const { webp } = shades;
const mark = withStyle(
  renderToStaticMarkup(createElement(Mark)),
  `.pip-skin{fill:${webp.skin}}.pip-dark{fill:${webp.dark}}.pip-light{fill:${webp.light}}`,
);
writeFileSync('public/favicon.svg', `${mark}\n`);
writeFileSync('docs/assets/mascot.svg', `${animatedPip()}\n`);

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

function withStyle(svg: string, style: string): string {
  return svg.replace('>', `><style>${style}</style>`);
}

/** The shades that src/index.css mixes from each format color, worked out by the browser. */
async function mixShades() {
  const page = await browser.newPage();
  const mixed = await page.evaluate(
    ([skins, ink]) => {
      const canvas = document.createElement('canvas').getContext('2d');
      const hex = (color: string) => {
        if (canvas === null) throw new Error('No canvas');
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        const [r = 0, g = 0, b = 0] = canvas.getImageData(0, 0, 1, 1).data;
        return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
      };
      return Object.entries(skins).map(([name, skin]) => [
        name,
        {
          skin,
          dark: hex(`color-mix(in oklab, ${skin}, ${ink} 24%)`),
          light: hex(`color-mix(in oklab, ${skin}, white 45%)`),
          line: hex(`color-mix(in oklab, ${skin}, ${ink} 48%)`),
        },
      ]);
    },
    [SKIN, INK] as const,
  );
  await page.close();
  type Shades = Record<'skin' | 'dark' | 'light' | 'line', string>;
  return Object.fromEntries(mixed) as Record<keyof typeof SKIN, Shades>;
}

/** A standalone SVG for the README. GitHub shows it as an image, so its styles live inside it. */
function animatedPip(): string {
  const { png, avif, jpg } = shades;
  const rules = PARTS.map(([part, property, shade]) => {
    const name = part.slice(1);
    const at = (when: string, color: string) => `${when}{${property}:${color}}`;
    return [
      `${part}{${property}:${webp[shade]};animation:${name} 14s infinite}`,
      `@keyframes ${name}{${at('0%,20%,100%', webp[shade])}${at('25%,45%', png[shade])}${at('50%,70%', avif[shade])}${at('75%,95%', jpg[shade])}}`,
    ].join('');
  });
  const waves = [0, 1, 2, 3, 4, 5].map(
    (wave) => `[data-wave="${String(wave)}"]{animation-delay:${String(wave * 90)}ms}`,
  );
  const style = [
    ...rules,
    ...waves,
    LINE,
    '@media (prefers-reduced-motion:reduce){*{animation:none!important}}',
  ].join('');
  // The top of a panel to hold on to, drawn first so that the fingers are in front of it.
  const panel = '<rect class="pip-skin" x="-16" y="372" width="480" height="60" rx="14"/>';
  return withStyle(renderToStaticMarkup(createElement(Pip, { skin: 'webp' })), style)
    .replace('viewBox="-16 -28 480 428"', 'viewBox="-16 -28 480 460"')
    .replace('</style>', `</style>${panel}`);
}

/** Pip looks over a ledge, in front of four format bands, and is another color in each one. */
function socialCard(): string {
  const bands = [
    { label: 'JPG', background: SKIN.jpg, body: 'webp' },
    { label: 'PNG', background: SKIN.png, body: 'avif' },
    { label: 'WebP', background: SKIN.webp, body: 'jpg' },
    { label: 'AVIF', background: SKIN.avif, body: 'png' },
  ] as const;
  const width = 1280 / bands.length;
  const font = (file: string) =>
    readFileSync(`node_modules/@fontsource-variable/${file}`).toString('base64');

  return `<style>
    @font-face { font-family: Display; font-weight: 200 800; src: url(data:font/woff2;base64,${font('bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2')}); }
    @font-face { font-family: Text; font-weight: 400 700; src: url(data:font/woff2;base64,${font('instrument-sans/files/instrument-sans-latin-wght-normal.woff2')}); }
    body { margin: 0; color: ${INK}; }
    .band { position: absolute; top: 0; width: ${String(width)}px; height: 640px; overflow: hidden; }
    .ledge { position: absolute; top: 556px; width: 100%; height: 84px; background: ${INK}; }
    .band svg { position: absolute; top: 122px; width: 521px; overflow: visible; }
    h1 { position: absolute; left: 60px; top: 44px; margin: 0; font: 800 172px/0.9 Display; letter-spacing: -0.03em; }
    .band b { position: absolute; left: 24px; bottom: 26px; font: 700 28px/1 Display; }
    p { position: absolute; left: 68px; top: 232px; width: 440px; margin: 0; font: 600 34px/1.2 Text; letter-spacing: -0.01em; }
    ${LINE}
  </style>
  ${bands
    .map(({ label, background, body }, index) => {
      const pip = renderToStaticMarkup(createElement(Pip, { skin: body }))
        .replaceAll(/id="[^"]*"/g, `id="clip-${label}"`)
        .replaceAll(/url\(#[^)]*\)/g, `url(#clip-${label})`);
      const colors = PARTS.map(
        ([part, property, shade]) => `.band-${label} ${part}{${property}:${shades[body][shade]}}`,
      );
      return `
        <div class="band band-${label}" style="left:${String(index * width)}px;background:${background}">
          <style>${colors.join('')}</style>
          <div class="ledge"></div>
          <div style="position:absolute;left:${String(728 - index * width)}px">${pip}</div>
          <b style="color:${background}">${label}</b>
        </div>`;
    })
    .join('')}
  <h1>Chameleon</h1>
  <p>Convert your files without uploading them.</p>`;
}
