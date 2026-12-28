import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { preview } from 'vite';
import { chooseTheme, expect, splitUnits, test, waitUntilSavedOffline } from './fixtures.ts';

const PHOTO = 'src/engine/fixtures/detailed.jpg';
const NOTE = 'Requirements change every cycle. Always confirm with the official notification.';

const add = (page: Page, path: string | { name: string; mimeType: string; buffer: Buffer }) =>
  page.getByTestId('file-input').setInputFiles(path);

const result = (page: Page) => page.getByRole('region', { name: 'Result' });

function watch(page: Page): string[] {
  const requests: string[] = [];
  page.context().on('request', (request) => {
    if (!request.url().startsWith('blob:')) requests.push(request.url());
  });
  return requests;
}

/** Waits for everything the page needs, then starts watching the network. */
async function open(page: Page, path: string): Promise<string[]> {
  // Saving the app and loading the codecs takes a while on a busy machine.
  test.slow();
  await page.goto(path);
  await expect(page.getByTestId('tools-ready')).toBeAttached({ timeout: 30_000 });
  // The app saves itself in the background on a first visit, which is requests of its own.
  await waitUntilSavedOffline(page);
  return watch(page);
}

async function download(page: Page): Promise<Buffer> {
  const started = page.waitForEvent('download');
  await result(page)
    .getByRole('link', { name: /^Download/ })
    .click();
  return readFile(await (await started).path());
}

async function makeFile(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Make the file' }).click();
}

test('names the file as the form wants, and says to keep that name', async ({ page }) => {
  await page.goto('/presets/upsc-photo');
  await add(page, PHOTO);
  await makeFile(page);
  await expect(result(page)).toContainText('File name: Pass. photo.jpg');
  await expect(result(page)).toContainText('rename it back before uploading');
});

test('finds a preset, and shows its source and date', async ({ page }) => {
  await page.goto('/presets');
  await expect(page.getByText(NOTE)).toBeVisible();
  const items = page.getByRole('listitem').filter({ hasText: 'Last verified' });
  await expect(items).toHaveCount(15);
  await expect(items.getByRole('link', { name: /^Source:/ })).toHaveCount(15);

  await page.getByLabel('Search').fill('neet signature');
  await expect(items).toHaveCount(1);
  await page.getByLabel('Search').fill('');
  await page.getByLabel('Category').selectOption('Entrance exams');
  await expect(items).toHaveCount(7);

  await page.getByRole('link', { name: 'NEET UG 2026 signature' }).click();
  // The note is on both pages, so wait for the new one before reading it.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('NEET UG 2026 signature');
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText('Last verified 20 Dec 2026')).toBeVisible();
  const report = page.getByRole('link', { name: 'Report outdated preset' });
  await expect(report).toHaveAttribute('href', /issues\/new\?template=preset_request\.yml&title=/);
});

test('makes an IBPS photo and checks the real file, without a request', async ({ page }) => {
  const requests = await open(page, '/presets/ibps-photo');
  await add(page, PHOTO);
  await expect(page.getByTestId('crop-box')).toBeVisible();
  await makeFile(page);
  await expect(result(page).getByText('Meets the checked requirements')).toBeVisible();
  const checks = result(page).getByRole('list', { name: 'Checklist' });
  await expect(checks).toContainText('Format: Pass. JPG');
  await expect(checks).toContainText('Dimensions: Pass. 200×230');
  await expect(checks).toContainText('File size: Pass.');
  await expect(checks).toContainText('Color: Pass. colour');
  expect(await splitUnits(page)).toEqual([]);
  const bytes = await download(page);
  expect(bytes.length).toBeGreaterThanOrEqual(20 * 1024);
  expect(bytes.length).toBeLessThanOrEqual(50_000);
  await expect(page.getByRole('heading', { name: '0 bytes uploaded' })).toBeVisible();
  expect(requests).toEqual([]);
});

test('offers larger pixels when the size can’t be reached, and waits to be asked', async ({
  page,
}) => {
  const requests = await open(page, '/presets/ibps-signature');
  await add(page, PHOTO);
  await makeFile(page);
  await expect(page.getByRole('alert')).toContainText('can’t reach 10 KB');
  expect(await splitUnits(page)).toEqual([]);
  await expect(result(page)).toBeHidden();
  const use = page.getByRole('button', { name: /^Use \d+×\d+ pixels instead$/ });
  // The size is only preferred, so one sentence says why, and one press is enough. Nothing is made
  // before it.
  await expect(page.getByRole('alert')).toContainText('preferred, not required');
  await expect(page.getByRole('checkbox', { name: /I understand/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Download/ })).toHaveCount(0);
  await use.click();
  await expect(result(page)).toContainText('Dimensions: Differs from preferred.');
  expect(await splitUnits(page)).toEqual([]);
  await expect(result(page).getByRole('status')).toHaveText('Dimensions differ from the preset');
  await expect(page.getByText('not the preferred pixel dimensions')).toBeVisible();
  await expect(result(page).getByRole('link', { name: /^Download ibps/ })).toBeVisible();

  // A new attempt goes back to the preset's own dimensions.
  await page.getByRole('button', { name: 'Make the file' }).click();
  await expect(page.getByRole('alert')).toContainText('At 140×60 pixels');
  await expect(use).toBeEnabled();
  expect(requests).toEqual([]);
});

/** A finger, as the browser would report it. */
function touch(target: Locator, type: string, pointerId: number, x: number, y: number) {
  return target.dispatchEvent(`pointer${type}`, {
    pointerId,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
    clientX: x,
    clientY: y,
    bubbles: true,
  });
}

async function crop(page: Page) {
  // The box is redrawn a moment after a finger moves, so this waits for two frames.
  await page.evaluate(
    () =>
      new Promise((drawn) => {
        requestAnimationFrame(() => requestAnimationFrame(drawn));
      }),
  );
  const value = await page.getByTestId('crop-box').getAttribute('data-crop');
  const [x = 0, y = 0, width = 0, height = 0] = (value ?? '').split(',').map(Number);
  return { x, y, width, height };
}

test('places the crop by touch: handles, dragging and pinching', async ({ page }) => {
  await page.goto('/presets/jee-main-photo');
  await add(page, PHOTO);
  const box = page.getByTestId('crop-box');
  await expect(box).toBeVisible();
  expect(await crop(page)).toEqual({ x: 0, y: 0, width: 600, height: 750 });
  const shown = await box.boundingBox();
  if (shown === null) throw new Error('no crop box');
  const perPixel = 600 / shown.width;

  // The bottom right handle.
  const handle = page.getByRole('button', { name: 'Bottom right handle' });
  const right = shown.x + shown.width;
  const bottom = shown.y + shown.height;
  await touch(handle, 'down', 1, right, bottom);
  await touch(handle, 'move', 1, right - 100, bottom - 100);
  await touch(handle, 'up', 1, right - 100, bottom - 100);
  const resized = await crop(page);
  expect(resized.width).toBeCloseTo(600 - 100 * perPixel, -1);
  expect(resized.height).toBeCloseTo(750 - 100 * perPixel, -1);
  expect([resized.x, resized.y]).toEqual([0, 0]);

  // One finger drags the box.
  const cx = shown.x + 80;
  const cy = shown.y + 80;
  await touch(box, 'down', 1, cx, cy);
  await touch(box, 'move', 1, cx + 30, cy + 40);
  await touch(box, 'up', 1, cx + 30, cy + 40);
  const moved = await crop(page);
  expect(moved.x).toBeCloseTo(30 * perPixel, -1);
  expect(moved.y).toBeCloseTo(40 * perPixel, -1);
  expect(moved.width).toBe(resized.width);

  // Two fingers moving together halve the box around its middle.
  await touch(box, 'down', 1, cx, cy);
  await touch(box, 'down', 2, cx + 100, cy);
  await touch(box, 'move', 2, cx + 50, cy);
  await touch(box, 'up', 2, cx + 50, cy);
  await touch(box, 'up', 1, cx, cy);
  const pinched = await crop(page);
  expect(pinched.width).toBeCloseTo(moved.width / 2, -1);
  expect(pinched.x + pinched.width / 2).toBeCloseTo(moved.x + moved.width / 2, -1);

  // Fingers that have lifted no longer move anything.
  await touch(box, 'move', 1, cx + 200, cy + 200);
  expect(await crop(page)).toEqual(pinched);
});

test('places the crop from the keyboard, and the file follows it', async ({ page }) => {
  await page.goto('/presets/jee-main-photo');
  await add(page, PHOTO);
  const box = page.getByTestId('crop-box');
  await box.focus();
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  const smaller = await crop(page);
  expect(smaller.width).toBeLessThan(600);
  await page.keyboard.press('ArrowRight');
  expect((await crop(page)).x).toBeGreaterThan(smaller.x);

  await page.getByRole('button', { name: 'Bottom right handle' }).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  const narrower = await crop(page);
  expect(narrower.width).toBeLessThan(smaller.width);
  expect(narrower.height).toBe(smaller.height);

  await makeFile(page);
  await expect(result(page)).toContainText(
    `Dimensions: No rule given. ${String(narrower.width)}×${String(narrower.height)}`,
  );
});

test('leaves a document that already fits alone, and fails one that is too small', async ({
  page,
}) => {
  const requests = await open(page, '/presets/jee-main-certificate');
  await add(page, 'src/engine/fixtures/pdf/photo.pdf');
  await expect(result(page)).toContainText('Meets the checked requirements');
  expect(await download(page)).toEqual(await readFile('src/engine/fixtures/pdf/photo.pdf'));

  await add(page, 'src/engine/fixtures/pdf/text.pdf');
  await expect(result(page)).toContainText('Does not meet the requirements');
  await expect(result(page)).toContainText('File size: Fail.');

  await add(page, 'src/engine/fixtures/pdf/locked.pdf');
  await expect(page.getByRole('alert')).toContainText('password-protected');
  expect(requests).toEqual([]);
});

test('adds filler to a document that is too small, but only when asked', async ({ page }) => {
  const requests = await open(page, '/presets/jee-main-certificate');
  const button = page.getByRole('button', { name: 'Add filler' });
  await add(page, 'src/engine/fixtures/pdf/photo.pdf');
  await expect(result(page)).toContainText('Meets the checked requirements');
  await expect(button).toBeHidden();

  const small = await readFile('src/engine/fixtures/pdf/text.pdf');
  await add(page, 'src/engine/fixtures/pdf/text.pdf');
  await expect(result(page)).toContainText('File size: Fail.');
  expect(await download(page)).toEqual(small);

  await button.click();
  await expect(result(page)).toContainText('Meets the checked requirements');
  await expect(result(page)).toContainText('File size: Pass.');
  await expect(result(page)).toContainText('Empty filler was added');
  await expect(button).toBeHidden();
  const padded = await download(page);
  expect(padded.length).toBeGreaterThanOrEqual(50 * 1024);
  expect(padded.length).toBeLessThanOrEqual(300 * 1000);
  expect((await PDFDocument.load(padded)).getPageCount()).toBe(3);

  // It opens, but only its password allows changes.
  await add(page, 'src/engine/fixtures/pdf/restricted.pdf');
  await button.click();
  await expect(page.getByRole('alert')).toContainText('This PDF is protected');
  expect(requests).toEqual([]);
});

test('compresses a document that is too big, and turns a scan into a PDF', async ({ page }) => {
  const doc = await PDFDocument.create();
  const jpg = await readFile(PHOTO);
  for (let i = 0; i < 3; i++) {
    const image = await doc.embedJpg(jpg);
    doc.addPage([600, 750]).drawImage(image, { x: 0, y: 0, width: 600, height: 750 });
  }
  const big = Buffer.from(await doc.save());
  expect(big.length).toBeGreaterThan(300_000);

  const requests = await open(page, '/presets/jee-main-certificate');
  await add(page, { name: 'big.pdf', mimeType: 'application/pdf', buffer: big });
  await expect(result(page)).toContainText('Meets the checked requirements', { timeout: 30_000 });
  expect((await download(page)).length).toBeLessThanOrEqual(300_000);

  await add(page, PHOTO);
  await expect(result(page)).toContainText('Format: Pass. PDF');
  expect((await download(page)).subarray(0, 5).toString()).toBe('%PDF-');
  expect(requests).toEqual([]);
});

test('makes a sheet of passport photos', async ({ page }) => {
  const requests = await open(page, '/passport');
  await expect(page.getByText('8 photos per sheet.')).toBeVisible();
  await add(page, PHOTO);
  await page.getByRole('button', { name: 'Make the sheet' }).click();
  await expect(page.getByRole('img', { name: 'The photo sheet' })).toBeVisible();
  expect((await download(page)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(requests).toEqual([]);
});

test('presets work with the server switched off', async ({ page }) => {
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  await page.goto(`${url}presets/cuet-ug-photo`);
  await add(page, 'src/engine/fixtures/scene.heic');
  await expect(page.getByTestId('crop-box')).toBeVisible();
  await page.goto(`${url}presets/jee-main-certificate`);
  await add(page, 'src/engine/fixtures/pdf/photo.pdf');
  await expect(result(page)).toContainText('Meets the checked requirements');
});

for (const theme of ['light', 'dark'] as const) {
  test(`preset pages fit a phone and meet WCAG AA, ${theme}`, async ({ page }) => {
    test.slow();
    await chooseTheme(page, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 800 });
    for (const path of ['/presets', '/presets/ibps-photo', '/passport']) {
      await page.goto(path);
      await waitUntilSavedOffline(page);
      if (path !== '/presets') {
        await add(page, PHOTO);
        await expect(page.getByTestId('crop-box')).toBeVisible();
      }
      if (path === '/presets/ibps-photo') {
        await makeFile(page);
        await expect(result(page)).toBeVisible();
      }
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
