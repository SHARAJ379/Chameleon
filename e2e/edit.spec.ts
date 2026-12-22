import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { PDFArray, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import type { Page } from '@playwright/test';
import { preview } from 'vite';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';

const text = 'src/engine/fixtures/pdf/text.pdf';

const add = (page: Page, path: string) => page.getByTestId('file-input').setInputFiles(path);

/** Playwright's WebKit for Windows can't draw off screen, unlike Safari. */
const canDraw = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== 'undefined');

/** Every request made from now on, other than to blob: addresses. */
function watch(page: Page): string[] {
  const requests: string[] = [];
  page.context().on('request', (request) => {
    if (!request.url().startsWith('blob:')) requests.push(request.url());
  });
  return requests;
}

async function ready(page: Page, button: string): Promise<string[]> {
  await expect(page.getByRole('button', { name: button, exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await waitUntilSavedOffline(page);
  return watch(page);
}

async function finish(page: Page, button: string, file: string): Promise<PDFDocument> {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible({ timeout: 60_000 });
  const started = page.waitForEvent('download');
  await page.getByRole('link', { name: file }).click();
  return PDFDocument.load(await readFile(await (await started).path()));
}

test('adds page numbers to the chosen pages, without a request', async ({ page }) => {
  await page.goto('/page-numbers');
  await add(page, text);
  await expect(page.getByText('3 pages').first()).toBeVisible();
  const requests = await ready(page, 'Add the numbers');
  await page.getByLabel('How it reads').selectOption('page-n-of-total');
  await page.getByLabel('Which pages (optional)').fill('2-3');
  const doc = await finish(page, 'Add the numbers', 'text-numbered.pdf');
  expect(doc.getPageCount()).toBe(3);
  // Only the numbered pages were drawn on, so only they gained instructions.
  const streams = (index: number) => {
    const contents = doc.getPage(index).node.Contents();
    return contents instanceof PDFArray ? contents.size() : 1;
  };
  expect(streams(1)).toBeGreaterThan(streams(0));
  expect(streams(2)).toBeGreaterThan(streams(0));
  expect(requests).toEqual([]);
});

test('adds a tiled watermark, without a request', async ({ page }) => {
  await page.goto('/watermark');
  await add(page, text);
  const requests = await ready(page, 'Add the watermark');
  await page.getByLabel('Layout').selectOption('tiled');
  const doc = await finish(page, 'Add the watermark', 'text-watermarked.pdf');
  expect(doc.getPageCount()).toBe(3);
  expect(requests).toEqual([]);
});

test('crops a PDF from the keyboard, without a request', async ({ page }) => {
  await page.goto('/crop-pdf');
  test.skip(!(await canDraw(page)), 'This browser can’t draw off screen');
  await add(page, text);
  await expect(page.getByTestId('crop-box')).toBeVisible({ timeout: 30_000 });
  const requests = await ready(page, 'Crop');
  const before = await page.getByTestId('crop-box').getAttribute('data-crop');
  await page.getByTestId('crop-box').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByTestId('crop-box')).not.toHaveAttribute('data-crop', before ?? '');
  const doc = await finish(page, 'Crop', 'text-cropped.pdf');
  const [first, second] = [doc.getPage(0).getCropBox(), doc.getPage(1).getCropBox()];
  const full = doc.getPage(0).getMediaBox();
  expect(first.width).toBeLessThan(full.width);
  expect(first).toEqual(second);
  expect(requests).toEqual([]);
});

/** Notes every place the checkbox and the last button have been, from the moment they appear. */
async function followControls(page: Page, button: string): Promise<() => Promise<string[]>> {
  await page.evaluate((name) => {
    // Chromium and Firefox scroll to hide a jump like this. Safari hasn't, so don't count on it.
    document.documentElement.style.overflowAnchor = 'none';
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    const top = (element?: Element | null) =>
      element ? String(Math.round(element.getBoundingClientRect().top + scrollY)) : null;
    const look = () => {
      const run = [...document.querySelectorAll('button')].find((b) => b.textContent === name);
      const check = top(document.querySelector('fieldset input[type=checkbox]'));
      const at = `checkbox ${String(check)}, button ${String(top(run))}`;
      if (check !== null && seen.at(-1) !== at) seen.push(at);
      requestAnimationFrame(look);
    };
    look();
  }, button);
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

for (const width of [390, 1280]) {
  test(`nothing moves under a tap while a page is drawn, at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/crop-pdf');
    test.skip(!(await canDraw(page)), 'This browser can’t draw off screen');
    // Fonts and offline saving settle first, so that only the drawing is measured.
    await waitUntilSavedOffline(page);
    const crop = await followControls(page, 'Crop');
    await add(page, text);
    await expect(page.getByTestId('crop-box')).toBeVisible({ timeout: 30_000 });
    expect(await crop()).toHaveLength(1);

    await page.goto('/sign');
    await add(page, text);
    await page.getByRole('button', { name: 'Type' }).click();
    await page.getByLabel('Your name').fill('Asha Rao');
    const sign = await followControls(page, 'Sign the PDF');
    await page.getByRole('button', { name: 'Use this signature' }).click();
    await expect(page.getByRole('img', { name: 'Page 1' })).toBeVisible({ timeout: 30_000 });
    expect(await sign()).toHaveLength(1);
  });
}

test.describe('with a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('draws a signature with a finger and places it', async ({ page }) => {
    await page.goto('/sign');
    test.skip(!(await canDraw(page)), 'This browser can’t draw off screen');
    await add(page, text);
    await expect(page.getByText('3 pages').first()).toBeVisible();
    await waitUntilSavedOffline(page);
    const requests = watch(page);

    // Touch events, which is what a finger sends.
    await page.getByTestId('signature-pad').evaluate((pad) => {
      const box = pad.getBoundingClientRect();
      const send = (type: string, x: number, y: number) => {
        pad.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            bubbles: true,
            clientX: box.left + x * box.width,
            clientY: box.top + y * box.height,
          }),
        );
      };
      send('pointerdown', 0.2, 0.6);
      for (let i = 0; i <= 20; i++) {
        send('pointermove', 0.2 + i * 0.03, 0.6 - Math.sin(i / 3) * 0.25);
      }
      send('pointerup', 0.8, 0.5);
    });
    await page.getByRole('button', { name: 'Use this signature' }).click();
    await expect(page.getByTestId('signature-preview')).toBeVisible({ timeout: 20_000 });

    await page.getByRole('button', { name: 'Put the signature on this page' }).click();
    await expect(page.getByTestId('crop-box')).toBeVisible();
    const doc = await finish(page, 'Sign the PDF', 'text-signed.pdf');
    const images = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'))?.toString();
    expect(images ?? '').toContain('Image');
    expect(doc.getPage(1).node.Resources()?.lookup(PDFName.of('XObject'))).toBeUndefined();
    await expect(page.getByText('not a certified digital signature').first()).toBeVisible();
    expect(requests).toEqual([]);
  });
});

for (const path of ['/sign', '/signature', '/page-numbers', '/watermark', '/crop-pdf']) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test('the signature maker types, cleans and sizes a signature for an exam', async ({ page }) => {
  await page.goto('/signature');
  test.skip(!(await canDraw(page)), 'This browser can’t draw off screen');
  await waitUntilSavedOffline(page);
  const requests = watch(page);
  await page.getByRole('button', { name: 'Type' }).click();
  await page.getByLabel('Your name').fill('Asha Rao');
  await page.getByRole('button', { name: 'Use this signature' }).click();
  await expect(page.getByTestId('signature-preview')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: /Download the signature/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make the file' })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Make the file' }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible({ timeout: 30_000 });
  expect(requests).toEqual([]);
});

test('the new tools open with the server switched off after one visit', async ({ page }) => {
  // A private server, so stopping it can't disturb tests that run at the same time.
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  for (const [path, heading] of [
    ['sign', 'Sign a PDF'],
    ['page-numbers', 'Add page numbers'],
    ['watermark', 'Add a watermark'],
    ['crop-pdf', 'Crop a PDF'],
  ] as const) {
    await page.goto(`${url}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    // Each tool opens a PDF, which needs the PDF worker and its fonts, all from the saved copy.
    await add(page, text);
    await expect(page.getByText('3 pages').first()).toBeVisible({ timeout: 30_000 });
  }
  await page.goto(`${url}signature`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Signature maker');
  if (await canDraw(page)) {
    await page.getByRole('button', { name: 'Type' }).click();
    await page.getByLabel('Your name').fill('Asha Rao');
    await page.getByRole('button', { name: 'Use this signature' }).click();
    await expect(page.getByTestId('signature-preview')).toBeVisible({ timeout: 20_000 });
  }
});
