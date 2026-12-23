import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { preview } from 'vite';
import { chooseTheme, expect, test, waitUntilSavedOffline } from './fixtures.ts';

const INPUTS = ['jpg', 'png', 'webp', 'avif', 'gif', 'bmp', 'heic'];
const fixture = (name: string) => `src/engine/fixtures/${name}`;

async function addFiles(page: Page, ...names: string[]): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(names.map(fixture));
}

const card = (page: Page, name: string) => page.getByRole('listitem', { name });

async function convert(page: Page, count: number): Promise<void> {
  await page.getByRole('button', { name: /^Convert \d+ files? to/ }).click();
  await expect(page.getByText(`${String(count)} of ${String(count)} converted`)).toBeVisible({
    timeout: 30_000,
  });
}

async function download(page: Page, name: string, button = 'Download'): Promise<Buffer> {
  const started = page.waitForEvent('download');
  const scope = button === 'Download' ? card(page, name) : page;
  await scope.getByRole(button === 'Download' ? 'link' : 'button', { name: button }).click();
  return readFile(await (await started).path());
}

const isJpg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

test('converts every input type, without a single request', async ({ page }) => {
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await page.getByText('JPG', { exact: true }).click();
  const names = INPUTS.map((format) => `scene.${format}`);
  await addFiles(page, ...names);
  await expect(page.getByRole('button', { name: 'Convert 7 files to JPG' })).toBeEnabled();

  const requests: string[] = [];
  page.context().on('request', (request) => {
    if (!request.url().startsWith('blob:')) requests.push(request.url());
  });
  await convert(page, 7);
  expect(requests).toEqual([]);
  await expect(page.getByRole('heading', { name: '0 bytes uploaded' })).toBeVisible();
  await expect(page.getByText('0 requests of any kind while working on files')).toBeVisible();

  expect(isJpg(await download(page, 'scene.heic'))).toBe(true);
  const zip = unzipSync(await download(page, '', 'Download all as ZIP'));
  expect(Object.keys(zip)).toHaveLength(7);
  expect(Object.values(zip).every(isJpg)).toBe(true);
});

for (const [format, magic] of [
  ['PNG', '\u0089PNG'],
  ['WebP', 'RIFF'],
  ['AVIF', 'ftypavif'],
] as const) {
  test(`writes ${format}`, async ({ page }) => {
    await page.goto('/');
    await page.getByText(format, { exact: true }).click();
    await addFiles(page, 'scene.jpg');
    await convert(page, 1);
    const bytes = await download(page, 'scene.jpg');
    expect(bytes.subarray(0, 16).toString('latin1')).toContain(magic);
  });
}

test('keeps a file under the size limit and explains problems', async ({ page }) => {
  await page.goto('/');
  await page.getByText('JPG', { exact: true }).click();
  await addFiles(page, 'phone.jpg', 'cmyk.jpg');
  await page.getByLabel('Keep each file under a size').check();
  await page.getByLabel('Largest size in KB').fill('2');
  await page.getByRole('button', { name: 'Convert 2 files to JPG' }).click();

  await expect(card(page, 'cmyk.jpg').getByRole('alert')).toContainText('CMYK');
  const bytes = await download(page, 'phone.jpg');
  expect(bytes.length).toBeLessThanOrEqual(2000);
  expect(bytes.toString('latin1')).not.toContain('SecretCamera');
});

test('changing a setting puts finished files back in line', async ({ page }) => {
  await page.goto('/');
  await addFiles(page, 'scene.png');
  await convert(page, 1);
  await page.getByLabel('Color').selectOption('grayscale');
  await expect(page.getByRole('button', { name: 'Convert 1 file to WebP' })).toBeEnabled();
  await expect(page.getByRole('link', { name: 'Download' })).toBeHidden();
  await convert(page, 1);
});

test('compares before and after, and gives focus back', async ({ page }) => {
  await page.goto('/');
  await addFiles(page, 'scene.heic');
  await convert(page, 1);
  const compare = page.getByRole('button', { name: 'Compare' });
  // By keyboard, because Safari doesn't focus a button that is clicked.
  await compare.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const name of ['Original', 'Converted']) {
    await expect
      .poll(() =>
        dialog.getByRole('img', { name }).evaluate((e: HTMLImageElement) => e.naturalWidth),
      )
      .toBe(96);
  }
  await dialog.getByRole('slider').fill('80');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(compare).toBeFocused();
});

test('takes dropped files', async ({ page }) => {
  await page.goto('/');
  const bytes = [...(await readFile(fixture('scene.png')))];
  const data = await page.evaluateHandle((content) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(content)], 'dropped.png', { type: 'image/png' }));
    return transfer;
  }, bytes);
  const panel = page.getByRole('region', { name: /Drop pictures here|hungry/ });
  await panel.dispatchEvent('dragover', { dataTransfer: data });
  await expect(page.getByRole('heading', { name: 'Let go. It’s hungry.' })).toBeVisible();
  await panel.dispatchEvent('drop', { dataTransfer: data, clientX: 200, clientY: 200 });
  await expect(card(page, 'dropped.png')).toBeVisible();
});

test('converts with the server switched off', async ({ page }) => {
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  await page.reload();
  await addFiles(page, 'scene.heic', 'scene.png');
  await page.getByText('AVIF', { exact: true }).click();
  await convert(page, 2);
});

for (const width of [360, 768, 1440]) {
  test(`fits ${String(width)}px with files and options showing`, async ({
    page,
    consoleProblems,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await addFiles(page, 'scene.heic', 'cutout.png', 'cmyk.jpg');
    await page.getByLabel('Resize').selectOption('pixels');
    await page.getByLabel('Width').fill('50');
    await page.getByText('JPG', { exact: true }).click();
    await page.getByRole('button', { name: 'Convert 3 files to JPG' }).click();
    await expect(page.getByText('2 of 3 converted')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    expect(consoleProblems).toEqual([]);
    await testInfo.attach(`${String(width)}px`, {
      // Hiding the caret would add a stylesheet, which the security policy blocks.
      body: await page.screenshot({
        fullPage: true,
        caret: 'initial',
        path: testInfo.outputPath('page.png'),
      }),
      contentType: 'image/png',
    });
    // To take the picture, WebKit adds a stylesheet of its own, which the policy blocks. Harmless.
    consoleProblems.length = 0;
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`results meet WCAG AA in the ${theme} theme`, async ({ page }) => {
    await chooseTheme(page, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await addFiles(page, 'cutout.png', 'cmyk.jpg');
    await page.getByText('JPG', { exact: true }).click();
    await page.getByRole('button', { name: 'Convert 2 files to JPG' }).click();
    await expect(page.getByText('1 of 2 converted')).toBeVisible();
    const scan = () =>
      new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
    expect((await scan()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Compare' }).click();
    expect((await scan()).violations).toEqual([]);
  });
}
