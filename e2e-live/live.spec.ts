import { readFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { headersFor, parseHeaders } from '../build/cloudflare-headers.ts';
import { checkAddresses, checkMissing, PARTS } from '../e2e/addresses.ts';
import { expect, formatButton, test, waitUntilSavedOffline } from '../e2e/fixtures.ts';

const rules = parseHeaders(readFileSync('public/_headers', 'utf8'));
const run = (page: Page, button: string) => page.getByRole('button', { name: button }).click();
const add = (page: Page, path: string) => page.getByTestId('file-input').setInputFiles(path);
const result = (page: Page) => page.getByRole('region', { name: 'Result' });

/** Every file the service worker says it saves, as paths. */
async function precached(page: Page): Promise<string[]> {
  const source = await (await page.request.get('/sw.js')).text();
  return [...source.matchAll(/url:"([^"]+)"/g)].map(
    ([, url = '']) => new URL(url, page.url()).pathname,
  );
}

test('sends the headers that were tested locally', async ({ page, request }, testInfo) => {
  await page.goto('/');
  const files = await precached(page);
  const asset = (ending: string) =>
    files.find((path) => path.startsWith('/assets/') && path.endsWith(ending)) ?? ending;
  const paths = [
    '/',
    '/presets/ibps-photo',
    asset('.js'),
    asset('.wasm'),
    '/sw.js',
    '/manifest.webmanifest',
  ];
  for (const path of paths) {
    const response = await request.get(path);
    expect.soft(response.status(), path).toBe(200);
    const sent = response.headers();
    // Printed, so that anything the host adds beyond _headers can be seen and reported.
    const expected = headersFor(rules, path);
    const extra = Object.keys(sent).filter((name) => !expected.has(name));
    console.log(`${testInfo.project.name} ${path} also sends: ${extra.join(', ')}`);
    for (const [name, value] of expected) {
      expect.soft(sent[name], `${path}: ${name}`).toBe(value);
    }
    if (path.endsWith('.wasm')) expect.soft(sent['content-type'], path).toBe('application/wasm');
    if (path === '/sw.js') expect.soft(sent['cache-control'] ?? '').not.toContain('immutable');
  }
});

test('missing pages and files are real 404s that aren’t cached', async ({ request }) => {
  await checkMissing(request);
});

test.describe('without the offline copy', () => {
  test.use({ serviceWorkers: 'block' });
  for (const [index, addresses] of PARTS.entries()) {
    test(`every address opens directly, on refresh and with a slash, part ${String(index + 1)}`, async ({
      page,
    }) => {
      await checkAddresses(page, addresses);
    });
  }
});

test('adds no outside script, and contacts no other server', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.context().on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('blob:') && new URL(url).origin !== new URL(baseURL ?? '').origin) {
      outside.push(url);
    }
  });
  await page.goto('/');
  await waitUntilSavedOffline(page);
  // Cloudflare adds this to pages when Web Analytics is switched on.
  expect(await page.content()).not.toContain('cloudflareinsights');
  expect(await page.content()).not.toContain('/cdn-cgi/');
  expect(outside).toEqual([]);
});

test('sets no cookies, on any file or after a conversion', async ({ page, context, request }) => {
  const setters: string[] = [];
  context.on('response', async (response) => {
    if ((await response.headerValue('set-cookie').catch(() => null)) !== null) {
      setters.push(response.url());
    }
  });
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await add(page, 'src/engine/fixtures/scene.jpg');
  await run(page, 'Convert 1 file to WebP');
  await expect(page.getByText('1 of 1 converted')).toBeVisible({ timeout: 60_000 });

  // The store of the whole browser context: every site, and cookies that scripts can't read.
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe('');

  // Asked for one by one too, since some browsers don't show what the service worker fetches.
  const paths = new Set([
    ...['/', '/privacy', '/merge', '/presets/ibps-photo', '/no/such/page', '/sw.js'],
    ...['/manifest.webmanifest', '/robots.txt', '/sitemap.xml', '/social-preview.png'],
    ...(await precached(page)),
  ]);
  await Promise.all(
    [...paths].map(async (path) => {
      const response = await request.get(path);
      if (response.headersArray().some(({ name }) => name.toLowerCase() === 'set-cookie')) {
        setters.push(path);
      }
    }),
  );
  console.log(`Checked ${String(paths.size)} addresses for Set-Cookie`);
  expect(paths.size).toBeGreaterThan(50);
  expect(setters).toEqual([]);
});

test('can be installed (Chromium)', async ({ browserName, baseURL }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be asked. Check the others by hand.');
  // A normal profile: a private window never counts as installable.
  const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'));
  try {
    const page = await context.newPage();
    await page.goto(baseURL ?? '');
    await waitUntilSavedOffline(page);
    const session = await context.newCDPSession(page);
    const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
    const manifest = await session.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('saves every file, then converts HEIC and PDFs offline', async ({
  page,
  context,
  consoleProblems,
}) => {
  await page.goto('/');
  await waitUntilSavedOffline(page);

  const wanted = await precached(page);
  expect(wanted.filter((path) => path.endsWith('.wasm')).length).toBeGreaterThan(5);
  const saved = await page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        paths.push(new URL(request.url).pathname);
      }
    }
    return paths;
  });
  expect(wanted.filter((path) => !saved.includes(path))).toEqual([]);

  await context.setOffline(true);
  // Without this, a browser that ignores the offline switch would pass while still online.
  const reached = await page.evaluate(() =>
    fetch(`/sw.js?probe=${String(Date.now())}`).then(
      () => true,
      () => false,
    ),
  );
  expect(reached, 'the browser is really offline').toBe(false);
  // The browser reports the failed probe in the console.
  await page.waitForTimeout(500);
  consoleProblems.length = 0;
  await page.reload();
  await formatButton(page, 'JPG').click();
  await add(page, 'src/engine/fixtures/scene.heic');
  await run(page, 'Convert 1 file to JPG');
  await expect(page.getByText('1 of 1 converted')).toBeVisible({ timeout: 60_000 });

  await page.goto('/merge');
  await add(page, 'src/engine/fixtures/pdf/text.pdf');
  await add(page, 'src/engine/fixtures/pdf/photo.pdf');
  await run(page, 'Make the PDF');
  await expect(result(page)).toBeVisible({ timeout: 60_000 });

  // Playwright's WebKit for Windows can't draw PDF pages, unlike Safari.
  if (await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')) {
    await page.goto('/pdf-to-images');
    await add(page, 'src/engine/fixtures/pdf/text.pdf');
    await run(page, 'Make pictures');
    await expect(result(page)).toBeVisible({ timeout: 60_000 });
  }

  await page.goto('/presets/cuet-ug-photo');
  await add(page, 'src/engine/fixtures/scene.heic');
  await expect(page.getByTestId('crop-box')).toBeVisible({ timeout: 60_000 });
});
