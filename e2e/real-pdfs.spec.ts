import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/*
 * The tools that draw pages or read them in a browser, on PDFs as other programs write them.
 * The other tools are tested on the same files in src/engine/pdf/real.test.ts.
 */
const FILES = [
  ['chrome', 1],
  ['excel', 7],
  ['latex', 3],
  ['slides', 12],
  ['word', 3],
] as const;

async function open(page: Page, tool: string, name: string): Promise<void> {
  await page.goto(`/${tool}`);
  await page.getByTestId('file-input').setInputFiles(`src/engine/fixtures/pdf/real/${name}.pdf`);
}

async function run(page: Page, button: string, link: string | RegExp): Promise<Buffer> {
  await page.getByRole('button', { name: button, exact: true }).click();
  const result = page.getByRole('region', { name: 'Result' });
  await expect(result).toBeVisible({ timeout: 60_000 });
  const started = page.waitForEvent('download');
  await result.getByRole('link', { name: link }).first().click();
  return readFile(await (await started).path());
}

const pageCount = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPageCount();

// A small file of slides, which pictures of its pages can't beat.
test('slides.pdf: Strong gives the original back, and Grayscale says it grew', async ({ page }) => {
  await page.goto('/compress');
  test.skip(
    !(await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')),
    'Cannot draw pages',
  );
  const original = readFileSync('src/engine/fixtures/pdf/real/slides.pdf');

  await open(page, 'compress', 'slides');
  await page.getByLabel('Strong.').check();
  const strong = await run(page, 'Compress', /\.pdf$/);
  expect(strong.equals(original)).toBe(true);
  await expect(page.getByText('This is your original, unchanged.')).toBeVisible();
  await expect(page.getByText('Pages are now pictures')).toBeHidden();

  await open(page, 'grayscale', 'slides');
  await page.getByRole('button', { name: 'Make it gray' }).click();
  // Said above the download link, so it is read first.
  const warning = page.getByText('This gray PDF is bigger than your original');
  await expect(warning).toBeVisible({ timeout: 60_000 });
  const link = page.getByRole('link', { name: 'slides-gray.pdf' });
  expect((await warning.boundingBox())?.y).toBeLessThan((await link.boundingBox())?.y ?? 0);
});

for (const [name, pages] of FILES) {
  test(`${name}.pdf: its text is read`, async ({ page }) => {
    await open(page, 'pdf-to-text', name);
    const text = (await run(page, 'Get the text', `${name}.txt`)).toString('utf8');
    expect(text.trim()).not.toBe('');
    const warning = page.getByText('letters join');
    await expect(warning).toHaveCount(name === 'word' ? 1 : 0);
  });

  test(`${name}.pdf: its pages are drawn, grayed, flattened and saved as pictures`, async ({
    page,
  }) => {
    test.slow();
    await page.goto('/grayscale');
    // Playwright's WebKit for Windows can't draw off screen, unlike Safari.
    test.skip(
      !(await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')),
      'Cannot draw pages',
    );

    await open(page, 'split', name);
    await expect(page.getByRole('img', { name: `Page ${String(pages)}` })).toBeVisible({
      timeout: 30_000,
    });

    await open(page, 'grayscale', name);
    const gray = await run(page, 'Make it gray', `${name}-gray.pdf`);
    expect(await pageCount(gray)).toBe(pages);

    await open(page, 'compress', name);
    await page.getByLabel('Strong.').check();
    const strong = await run(page, 'Compress', /\.pdf$/);
    expect(await pageCount(strong)).toBe(pages);

    await open(page, 'pdf-to-images', name);
    const first = await run(page, 'Make pictures', /-page-1\.jpg$|^.*\.jpg$/);
    expect(first.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });
}
