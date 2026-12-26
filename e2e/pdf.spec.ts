import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { preview } from 'vite';
import { chooseTheme, expect, splitUnits, test, waitUntilSavedOffline } from './fixtures.ts';

const pdf = (name: string) => `src/engine/fixtures/pdf/${name}`;

const add = (page: Page, ...paths: string[]) => page.getByTestId('file-input').setInputFiles(paths);

const NO_DRAWING = 'This browser is too old to draw PDF pages.';

/** Playwright's WebKit for Windows can't draw off screen, unlike Safari. */
const canDraw = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== 'undefined');

/** Collects every request made from now on. */
function watch(page: Page): string[] {
  const requests: string[] = [];
  page.context().on('request', (request) => {
    if (!request.url().startsWith('blob:')) requests.push(request.url());
  });
  return requests;
}

async function run(page: Page, button: string): Promise<void> {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible({ timeout: 60_000 });
  expect(await splitUnits(page)).toEqual([]);
}

async function download(page: Page, name: string): Promise<Buffer> {
  const started = page.waitForEvent('download');
  await page.getByRole('link', { name }).click();
  return readFile(await (await started).path());
}

const pageCount = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

/** Waits until files are open and the tool's code is loaded, then starts watching the network. */
async function ready(page: Page, button: string): Promise<string[]> {
  await expect(page.getByRole('button', { name: button, exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  // The app saves itself in the background on a first visit, which is requests of its own.
  await waitUntilSavedOffline(page);
  return watch(page);
}

test('merges PDFs and pictures in the chosen order, without a request', async ({ page }) => {
  await page.goto('/merge');
  await add(page, pdf('text.pdf'), 'src/engine/fixtures/scene.heic', pdf('restricted.pdf'));
  await expect(page.getByText('3 pages').first()).toBeVisible();
  const requests = await ready(page, 'Make the PDF');

  // Move the picture to the front from the keyboard.
  await page.getByRole('button', { name: 'Move scene.heic', exact: true }).focus();
  // As fast as the keys can be pressed: nothing may depend on how far the page has scrolled.
  const rows = page.locator('main ol > li');
  const names = () => rows.evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')));
  for (const key of ['Space', 'ArrowDown', 'Escape']) await page.keyboard.press(key);
  await expect.poll(names).toEqual(['text.pdf', 'scene.heic', 'restricted.pdf']);
  for (const key of ['Space', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Space']) {
    await page.keyboard.press(key);
  }
  await expect.poll(names).toEqual(['scene.heic', 'text.pdf', 'restricted.pdf']);
  await expect(page.getByRole('button', { name: 'Move scene.heic', exact: true })).toBeFocused();
  await expect(page.getByText('scene.heic dropped, 1 of 3')).toBeAttached();

  await run(page, 'Make the PDF');
  const merged = await download(page, 'merged.pdf');
  expect(await pageCount(merged)).toBe(7);
  expect(merged.toString('latin1')).not.toContain('SecretAuthor');
  expect(requests).toEqual([]);
});

test('turns pictures into pages of the chosen size', async ({ page }) => {
  await page.goto('/images-to-pdf');
  await add(page, 'src/engine/fixtures/scene.jpg', 'src/engine/fixtures/cutout.png');
  const requests = await ready(page, 'Make the PDF');
  await page.getByLabel('Page size').selectOption('letter');
  await run(page, 'Make the PDF');
  const doc = await PDFDocument.load(await download(page, 'pictures.pdf'));
  expect(doc.getPageCount()).toBe(2);
  expect(doc.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
  expect(requests).toEqual([]);
});

test('deletes, turns and splits pages', async ({ page }) => {
  await page.goto('/organize');
  await add(page, pdf('text.pdf'));
  await expect(
    (await canDraw(page)) ? page.getByRole('img', { name: 'Page 3' }) : page.getByText(NO_DRAWING),
  ).toBeVisible({ timeout: 30_000 });
  const requests = await ready(page, 'Save');
  await page.getByRole('button', { name: 'Delete page 2' }).click();
  await page.getByRole('button', { name: 'Turn page 1' }).click();
  await page.getByLabel('Save as').selectOption('ranges');
  await page.getByLabel('Ranges, one PDF each').fill('1, 2-9');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('isn’t a page range');
  await page.getByLabel('Ranges, one PDF each').fill('1, 2');
  await run(page, 'Save');
  const doc = await PDFDocument.load(await download(page, 'text-part-1.pdf'));
  expect(doc.getPage(0).getRotation().angle).toBe(90);
  const zip = unzipSync(await download(page, 'Download all as ZIP'));
  expect(Object.keys(zip)).toEqual(['text-part-1.pdf', 'text-part-2.pdf']);
  expect(requests).toEqual([]);
});

test('Split PDF cuts into single pages or ranges', async ({ page }) => {
  await page.goto('/split');
  await add(page, pdf('text.pdf'));
  const requests = await ready(page, 'Save');
  await expect(page.getByRole('button', { name: /^(Turn|Delete) page/ })).toHaveCount(0);
  await run(page, 'Save');
  expect(Object.keys(unzipSync(await download(page, 'Download all as ZIP')))).toEqual([
    'text-part-1.pdf',
    'text-part-2.pdf',
    'text-part-3.pdf',
  ]);
  await page.getByLabel('Save as').selectOption('ranges');
  await page.getByLabel('Ranges, one PDF each').fill('1-2, 3');
  await run(page, 'Save');
  expect(await pageCount(await download(page, 'text-part-1.pdf'))).toBe(2);
  expect(requests).toEqual([]);
});

test('Rotate PDF turns one page or all of them, and keeps every page', async ({ page }) => {
  await page.goto('/rotate');
  await add(page, pdf('text.pdf'));
  const requests = await ready(page, 'Save');
  await page.getByRole('button', { name: 'Turn all pages' }).click();
  await page.getByRole('button', { name: 'Turn page 2' }).click();
  await run(page, 'Save');
  const doc = await PDFDocument.load(await download(page, 'text-rotated.pdf'));
  expect(doc.getPages().map((each) => each.getRotation().angle)).toEqual([90, 180, 90]);
  expect(requests).toEqual([]);
});

test('splits a 120 page PDF into single pages', async ({ page }) => {
  test.slow();
  await page.goto('/organize');
  await add(page, pdf('long.pdf'));
  await ready(page, 'Save');
  await page.getByLabel('Save as').selectOption('each');
  await run(page, 'Save');
  expect(Object.keys(unzipSync(await download(page, 'Download all as ZIP')))).toHaveLength(120);
});

test('compresses lightly, and says when a size is out of reach', async ({ page }) => {
  await page.goto('/compress');
  await add(page, pdf('photo.pdf'));
  const requests = await ready(page, 'Compress');
  await run(page, 'Compress');
  const original = await readFile(pdf('photo.pdf'));
  const smaller = await download(page, 'photo-compressed.pdf');
  expect(smaller.length).toBeLessThan(original.length / 2);
  expect(await pageCount(smaller)).toBe(2);
  const text = smaller.toString('latin1');
  expect(text).not.toContain('SecretAuthor');

  await page.getByLabel('Largest size in KB').fill('1');
  await page.getByRole('button', { name: 'Compress', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('can’t get this under 1 KB');
  expect(await splitUnits(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test('compresses strongly, with a warning first', async ({ page }) => {
  await page.goto('/compress');
  test.skip(!(await canDraw(page)), 'Cannot draw pages');
  await add(page, pdf('scanned.pdf'));
  const requests = await ready(page, 'Compress');
  await page.getByLabel('Strong.').check();
  await expect(page.getByText('text can no longer be selected')).toBeVisible();
  await page.getByLabel('Largest size in KB').fill('60');
  await run(page, 'Compress');
  const bytes = await download(page, 'scanned-compressed.pdf');
  expect(bytes.length).toBeLessThanOrEqual(60_000);
  expect(requests).toEqual([]);
});

test('saves every page as a picture and makes a PDF gray', async ({ page }) => {
  await page.goto('/pdf-to-images');
  await add(page, pdf('text.pdf'));
  if (!(await canDraw(page))) {
    await page.getByRole('button', { name: 'Make pictures' }).click();
    await expect(page.getByRole('alert')).toContainText(NO_DRAWING, { timeout: 30_000 });
    return;
  }
  let requests = await ready(page, 'Make pictures');
  await run(page, 'Make pictures');
  const zip = unzipSync(await download(page, 'Download all as ZIP'));
  expect(Object.keys(zip)).toEqual(['text-page-1.jpg', 'text-page-2.jpg', 'text-page-3.jpg']);
  expect(requests).toEqual([]);

  // Another tool opens from the menu, and its page is fetched from the app's own saved files.
  await page.getByRole('button', { name: /All tools/ }).click();
  await page.getByRole('link', { name: /^Grayscale PDF/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Grayscale PDF' })).toBeVisible();
  await add(page, pdf('photo.pdf'));
  requests = await ready(page, 'Make it gray');
  await run(page, 'Make it gray');
  expect(await pageCount(await download(page, 'photo-gray.pdf'))).toBe(2);
  expect(requests).toEqual([]);
});

test('asks for the password of a locked PDF, and explains a broken one', async ({ page }) => {
  await page.goto('/merge');
  await add(page, pdf('locked.pdf'), pdf('corrupt.pdf'), pdf('truncated.pdf'));
  await expect(page.getByText('locked.pdf is locked with a password.')).toBeVisible();
  await expect(page.getByText('corrupt.pdf is damaged')).toBeVisible();
  await expect(page.getByText('truncated.pdf is damaged')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();

  await page.getByRole('button', { name: 'Remove corrupt.pdf' }).click();
  await page.getByRole('button', { name: 'Remove truncated.pdf' }).click();
  await page.getByLabel('Password for locked.pdf').fill('wrong');
  await page.keyboard.press('Enter');
  await expect(page.getByText('That password doesn’t open locked.pdf.')).toBeVisible();
  await page.getByLabel('Password for locked.pdf').fill('open-sesame');
  await page.keyboard.press('Enter');
  await run(page, 'Make the PDF');
  await expect(page.getByText('The new PDF is not password protected.')).toBeVisible();
  expect(await pageCount(await download(page, 'merged.pdf'))).toBe(3);
});

test('PDF tools work with the server switched off', async ({ page }) => {
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  await page.goto(`${url}merge`);
  await add(page, pdf('text.pdf'), pdf('photo.pdf'));
  await run(page, 'Make the PDF');
  if (!(await canDraw(page))) return;
  await page.goto(`${url}pdf-to-images`);
  await add(page, pdf('text.pdf'));
  await run(page, 'Make pictures');
});

for (const theme of ['light', 'dark'] as const) {
  test(`PDF pages fit a phone and meet WCAG AA, ${theme}`, async ({ page }) => {
    test.slow();
    await chooseTheme(page, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 800 });
    for (const path of ['/merge', '/organize', '/compress', '/pdf-to-images', '/grayscale']) {
      await page.goto(path);
      await add(page, pdf('text.pdf'));
      await expect(page.getByText('3 pages').first()).toBeVisible({ timeout: 30_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(0);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations, path).toEqual([]);
    }
  });
}
