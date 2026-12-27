import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { PDFDocument } from '@cantoo/pdf-lib';
import type { Page } from '@playwright/test';
import { preview } from 'vite';
import { TOOLS } from '../src/app/tools.ts';
import { chooseTheme, expect, test, waitUntilSavedOffline } from './fixtures.ts';

const pdf = (name: string) => `src/engine/fixtures/pdf/${name}`;
const picture = (name: string) => `src/engine/fixtures/${name}`;

const add = (page: Page, path: string) => page.getByTestId('file-input').setInputFiles(path);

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

async function finish(page: Page, button: string, file: string): Promise<Buffer> {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible({ timeout: 60_000 });
  const started = page.waitForEvent('download');
  await page.getByRole('link', { name: file }).click();
  return readFile(await (await started).path());
}

test('protects a PDF with AES-256 and says so, without a request', async ({ page }) => {
  await page.goto('/protect');
  await add(page, pdf('text.pdf'));
  await expect(page.getByText('3 pages').first()).toBeVisible();
  await waitUntilSavedOffline(page);
  const requests = watch(page);
  await expect(page.getByText('Encryption used: AES-256')).toBeVisible();

  const button = page.getByRole('button', { name: 'Protect the PDF', exact: true });
  await expect(button).toBeDisabled();
  await page.getByLabel('Password to open the PDF').fill('s3cret-pass');
  await page.getByLabel('Type it again').fill('different');
  await expect(page.getByRole('alert').filter({ hasText: 'different' })).toBeVisible();
  await expect(button).toBeDisabled();
  await page.getByLabel('Type it again').fill('s3cret-pass');
  await expect(button).toBeEnabled();

  const bytes = await finish(page, 'Protect the PDF', 'text-protected.pdf');
  const text = bytes.toString('latin1');
  expect(text).toMatch(/\/V 5\b/);
  expect(text).toMatch(/\/R 6\b/);
  expect(text).toContain('/AESV3');
  await expect(PDFDocument.load(bytes)).rejects.toThrow();
  await expect(PDFDocument.load(bytes, { password: 'wrong' })).rejects.toThrow();
  expect((await PDFDocument.load(bytes, { password: 's3cret-pass' })).getPageCount()).toBe(3);
  await expect(page.getByText('If you forget the password').first()).toBeVisible();
  expect(requests).toEqual([]);
});

test('unlocks only with the password, and says when it is wrong', async ({ page }) => {
  await page.goto('/unlock');
  await add(page, pdf('locked.pdf'));
  const field = page.getByLabel(/^Password for locked.pdf/);
  await expect(field).toBeVisible({ timeout: 30_000 });
  await waitUntilSavedOffline(page);
  const requests = watch(page);
  await field.fill('not-it');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('That password doesn’t open locked.pdf')).toBeVisible();

  await field.fill('open-sesame');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove the password' })).toBeEnabled({
    timeout: 30_000,
  });
  const bytes = await finish(page, 'Remove the password', 'locked-unlocked.pdf');
  expect(bytes.toString('latin1')).not.toContain('/Encrypt');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  expect(requests).toEqual([]);
});

test('reads the text of a PDF, and says plainly when a scan has none', async ({ page }) => {
  await page.goto('/pdf-to-text');
  await add(page, pdf('text.pdf'));
  const requests = await ready(page, 'Get the text');
  const bytes = await finish(page, 'Get the text', 'text.txt');
  expect(bytes.toString('utf8')).toContain('Page 2');

  await add(page, pdf('scanned.pdf'));
  await expect(page.getByText('1 page').first()).toBeVisible();
  await page.getByRole('button', { name: 'Get the text', exact: true }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'no text' });
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await expect(alert).toContainText('OCR');
  expect(requests).toEqual([]);
});

test('shows and removes the hidden details of a PDF and of a photo', async ({ page }) => {
  await page.goto('/metadata');
  await waitUntilSavedOffline(page);
  const requests = watch(page);

  await add(page, pdf('text.pdf'));
  const found = page.getByRole('region', { name: 'What was found' });
  await expect(found).toContainText('SecretAuthor', { timeout: 30_000 });
  const pdfBytes = await finish(page, 'Remove these details', 'text-clean.pdf');
  expect(pdfBytes.toString('latin1')).not.toMatch(/SecretAuthor|SecretTitle|\/Producer|\/ModDate/);

  await add(page, picture('phone.jpg'));
  await expect(found).toContainText('GPS position', { timeout: 30_000 });
  await expect(found).toContainText('SecretCamera');
  const jpg = await finish(page, 'Remove these details', 'phone-clean.jpg');
  expect(jpg.toString('latin1')).not.toContain('SecretCamera');
  expect(requests).toEqual([]);
});

test('edit tools offer to remove hidden details, on by default, and list them', async ({
  page,
}) => {
  await page.goto('/crop-pdf');
  test.skip(!(await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')), 'No drawing');
  await add(page, pdf('text.pdf'));
  const group = page.getByRole('group', { name: 'Hidden details in this PDF' });
  const box = group.getByRole('checkbox');
  await expect(box).toBeChecked();
  await expect(group).toContainText('These will be removed from the new PDF');
  await expect(group).toContainText('SecretAuthor', { timeout: 30_000 });
  await box.uncheck();
  await expect(group).toContainText('These stay in the new PDF, exactly as they are');
  await ready(page, 'Crop');
  const bytes = await finish(page, 'Crop', 'text-cropped.pdf');
  expect(bytes.toString('latin1')).toContain('SecretAuthor');
});

test.describe('the tool menu', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('is closed on the home page, has the five categories, and searches', async ({ page }) => {
    await page.goto('/');
    const open = page.getByRole('button', { name: /All tools/ });
    // The home page lists the tools too, further down.
    const menu = page.getByRole('navigation', { name: 'Tools' });
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(menu.getByRole('heading', { name: 'Organize', exact: true })).toHaveCount(0);

    await open.tap();
    for (const name of ['Organize', 'Optimize', 'Convert', 'Edit', 'Security']) {
      await expect(menu.getByRole('heading', { name, exact: true })).toBeVisible();
    }
    for (const name of [
      'Split PDF',
      'Rotate PDF',
      'Remove pages',
      'Extract pages',
      'Organize pages',
    ]) {
      await expect(menu.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);

    await page.getByRole('searchbox', { name: 'Search the tools' }).fill('password');
    await expect(menu.getByRole('link', { name: /^Protect PDF/ })).toBeVisible();
    await expect(menu.getByRole('link', { name: /^Unlock PDF/ })).toBeVisible();
    await expect(menu.getByRole('link', { name: /^Merge PDF/ })).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Search the tools' }).fill('zzzzqq');
    await expect(page.getByText('No tool matches')).toBeVisible();

    await page.getByRole('searchbox', { name: 'Search the tools' }).fill('protect');
    await menu.getByRole('link', { name: /^Protect PDF/ }).tap();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Protect a PDF');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
  });

  test('works from the keyboard and closes with Escape', async ({ page }) => {
    await page.goto('/');
    const open = page.getByRole('button', { name: /All tools/ });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('searchbox', { name: 'Search the tools' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(open).toBeFocused();
  });
});

test('every tool in the menu opens its page', async ({ page }) => {
  test.slow();
  await page.goto('/');
  await waitUntilSavedOffline(page);
  const menu = page.getByRole('button', { name: /All tools/ });
  // Not the few links beside it, which are the popular tools.
  const tools = page.getByRole('navigation', { name: 'Tools', exact: true });
  await menu.click();
  const names = await tools
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.querySelector('span')?.textContent ?? ''));
  expect(names).toHaveLength(TOOLS.length);
  for (const name of names) {
    // Moves inside the app, as a person would, so that nothing is cut off while it loads.
    if ((await menu.getAttribute('aria-expanded')) !== 'true') await menu.click();
    await tools.getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: /no page at this address/ })).toHaveCount(0);
  }
});

for (const path of [
  '/protect',
  '/unlock',
  '/pdf-to-text',
  '/split',
  '/rotate',
  '/remove-pages',
  '/extract-pages',
  '/metadata',
  '/privacy',
]) {
  test(`${path} has no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}

test('the open tool menu has no accessibility violations, in both themes', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    await chooseTheme(page, theme);
    await page.goto('/');
    await page.getByRole('button', { name: /All tools/ }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
});

test('removes and extracts pages', async ({ page }) => {
  await page.goto('/remove-pages');
  await add(page, pdf('text.pdf'));
  await expect(page.getByText('3 pages').first()).toBeVisible();
  await waitUntilSavedOffline(page);
  const requests = watch(page);
  await page.getByLabel('Pages to remove').fill('2');
  const removed = await finish(page, 'Remove them', 'text-removed.pdf');
  expect((await PDFDocument.load(removed)).getPageCount()).toBe(2);

  await page.getByRole('button', { name: /All tools/ }).click();
  await page.getByRole('link', { name: /^Extract pages/ }).click();
  // The old page stays until the new one has loaded, so wait before using its file box.
  await expect(page.getByRole('heading', { level: 1, name: 'Extract pages' })).toBeVisible();
  await add(page, pdf('text.pdf'));
  await expect(page.getByText('3 pages').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Extract them' })).toBeDisabled();
  await page.getByLabel('Pages to keep').fill('9');
  await page.getByRole('button', { name: 'Extract them' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'isn’t a page range' })).toBeVisible();
  await page.getByLabel('Pages to keep').fill('3, 1');
  const extracted = await finish(page, 'Extract them', 'text-extracted.pdf');
  expect((await PDFDocument.load(extracted)).getPageCount()).toBe(2);
  expect(requests).toEqual([]);
});

test('the new tools open with the server switched off after one visit', async ({ page }) => {
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  for (const [path, heading] of [
    ['protect', 'Protect a PDF'],
    ['unlock', 'Unlock a PDF'],
    ['pdf-to-text', 'PDF to text'],
    ['metadata', 'Hidden details cleaner'],
    ['remove-pages', 'Remove pages'],
  ] as const) {
    await page.goto(`${url}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    // Each page starts its PDF worker and fonts from the saved copy. Let that finish.
    await page.waitForLoadState('networkidle');
  }
  await page.goto(`${url}pdf-to-text`);
  await add(page, pdf('text.pdf'));
  await page.getByRole('button', { name: 'Get the text', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible({ timeout: 60_000 });
});
