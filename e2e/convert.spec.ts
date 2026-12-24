import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { preview } from 'vite';
import {
  chooseTheme,
  expect,
  splitUnits,
  test,
  tightIcons,
  waitUntilSavedOffline,
} from './fixtures.ts';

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

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`shows that it is still working, with motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.clock.install();
    // The converter gets its file but never starts, so that the wait can be looked at.
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        override postMessage(message: { type: string }) {
          if (message.type !== 'convert') super.postMessage(message);
          else Object.assign(window, { converter: this });
        }
      };
    });
    await page.goto('/');
    await addFiles(page, 'scene.jpg');
    await page.getByRole('button', { name: /^Convert 1 file to/ }).click();

    const file = card(page, 'scene.jpg');
    const bar = file.getByRole('progressbar', { name: 'Converting scene.jpg' });
    await expect(bar).toBeVisible();
    await expect(file.getByText('Opening the file…')).toBeVisible();
    // No percentage, seen or read out.
    await expect(bar).not.toHaveAttribute('aria-valuenow');
    await expect(file).not.toContainText('%');
    const moving = await bar.evaluate((element) => element.getAnimations({ subtree: true }).length);
    expect(moving).toBe(reducedMotion === 'reduce' ? 0 : 1);

    await page.evaluate(() => {
      const { converter } = window as unknown as { converter: Worker };
      const data = { type: 'progress', progress: { stage: 'saving' } };
      converter.dispatchEvent(new MessageEvent('message', { data }));
    });
    await expect(file.getByText('Making the new file…')).toBeVisible();

    const patience = 'Large photos can take a little while.';
    await page.clock.runFor(2000);
    await expect(page.getByText(patience)).toHaveCount(0);
    await page.clock.runFor(1500);
    await expect(file.getByText(`Making the new file. ${patience}`)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: patience })).toHaveCount(1);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);

    await file.getByRole('button', { name: 'Cancel' }).click();
    await expect(bar).toBeHidden();
    await expect(file.getByText(patience)).toBeHidden();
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

test('doesn’t offer another try when it can’t help, and says why', async ({ page }) => {
  await page.goto('/');
  await addFiles(page, 'scene.png', 'cmyk.jpg');
  await page.getByRole('button', { name: 'Convert 2 files to WebP' }).click();
  const nothing = page.getByRole('button', { name: 'Nothing left to convert' });
  await expect(nothing).toBeDisabled();
  await expect(nothing).toHaveAccessibleDescription(/trying again won’t help/);
  await expect(page.getByRole('status').filter({ hasText: 'won’t help' })).toBeVisible();

  // Other settings can’t help that file either. The good one can be converted again.
  await page.getByLabel('Color').selectOption('grayscale');
  await expect(card(page, 'cmyk.jpg').getByRole('alert')).toContainText('CMYK');
  await page.getByRole('button', { name: 'Convert 1 file to WebP' }).click();
  await expect(page.getByText('1 of 2 converted')).toBeVisible();
  await expect(nothing).toBeDisabled();

  // A new file can be converted as always.
  await addFiles(page, 'scene.png');
  await expect(page.getByRole('button', { name: 'Convert 1 file to WebP' })).toBeEnabled();
});

test('asks for other settings when only those can help', async ({ page }) => {
  await page.goto('/');
  await addFiles(page, 'scene.png');
  await page.getByLabel('Resize').selectOption('pixels');
  await page.getByLabel('Width').fill('17000');
  await page.getByRole('button', { name: 'Convert 1 file to WebP' }).click();
  await expect(page.getByText('Change them to try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nothing left to convert' })).toBeDisabled();
  await page.getByLabel('Width').fill('50');
  await convert(page, 1);
  await expect(page.getByText('Change them to try again.')).toHaveCount(0);
});

test.describe('when part of the app doesn’t load', () => {
  test.use({ serviceWorkers: 'block' });
  test('another try stays possible, and works', async ({ page, consoleProblems }) => {
    await page.route('**/*.wasm', (route) => route.abort());
    await page.goto('/');
    await addFiles(page, 'scene.png');
    const button = page.getByRole('button', { name: 'Convert 1 file to WebP' });
    await button.click();
    await expect(card(page, 'scene.png').getByRole('alert')).toContainText('try again');
    await page.unroute('**/*.wasm');
    // Nothing but the failed file is left, so the same button now says what it does.
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('1 of 1 converted')).toBeVisible();
    // The browser itself reports the requests that were stopped here.
    consoleProblems.length = 0;
  });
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
  // Browsers keep sending this while a file is held. The first can come before the page listens.
  await expect(async () => {
    await panel.dispatchEvent('dragover', { dataTransfer: data });
    await expect(page.getByRole('heading', { name: 'Let go. It’s hungry.' })).toBeVisible({
      timeout: 500,
    });
  }).toPass();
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
    if (width < 768) await page.getByRole('button', { name: /^File size and settings/ }).click();
    await page.getByLabel('Resize').selectOption('pixels');
    await page.getByLabel('Width').fill('50');
    await page.getByText('JPG', { exact: true }).click();
    await page.getByRole('button', { name: 'Convert 3 files to JPG' }).click();
    await expect(page.getByText('2 of 3 converted')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    expect(await splitUnits(page)).toEqual([]);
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
    expect(await tightIcons(page)).toEqual([]);
    await page.getByRole('button', { name: 'Compare' }).click();
    expect((await scan()).violations).toEqual([]);
  });
}

test('turns and flips an AVIF just as the browser does', async ({ page, browserName }) => {
  test.slow();
  // Made from three files, by changing the numbers in them: 0 to 3 quarter turns, and 0 or 1 to flip.
  const variant = async (name: string, turn: number | null, flip: number | null) => {
    const bytes = await readFile(`src/engine/fixtures/${name}`);
    for (const [box, value] of [
      ['irot', turn],
      ['imir', flip],
    ] as const) {
      const at = bytes.indexOf(box, 0, 'latin1');
      expect(at === -1).toBe(value === null);
      if (value !== null) bytes[at + 4] = value;
    }
    const label = [
      turn === null ? '' : `turn-${String(turn)}`,
      flip === null ? '' : `flip-${String(flip)}`,
    ];
    return {
      name: `${label.filter(Boolean).join('-')}.avif`,
      mimeType: 'image/avif',
      buffer: bytes,
    };
  };
  const files = await Promise.all([
    ...[0, 1, 2, 3].map((turn) => variant('turned-6.avif', turn, null)),
    ...[0, 1].map((flip) => variant('turned-2.avif', null, flip)),
    ...[0, 1, 2, 3].flatMap((turn) => [0, 1].map((flip) => variant('turned-7.avif', turn, flip))),
  ]);

  await page.goto('/');
  // The second file is stored 64 wide, and is 96 wide once it is turned.
  const width = await page.evaluate(
    async (data) => {
      const image = new Image();
      image.src = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]),
      );
      return image.decode().then(
        () => image.naturalWidth,
        () => null,
      );
    },
    files[1]?.buffer.toString('base64') ?? '',
  );
  // Playwright's WebKit can't show AVIF on Windows, and doesn't turn it on Linux.
  test.skip(browserName === 'webkit' && width !== 96, 'This WebKit doesn’t turn AVIF itself');
  expect(width).toBe(96);

  await page.getByText('PNG', { exact: true }).click();
  await page.getByTestId('file-input').setInputFiles(files);
  await page.getByRole('button', { name: 'Convert 14 files to PNG' }).click();
  await expect(page.getByText('14 of 14 converted')).toBeVisible({ timeout: 60_000 });

  for (const { name, buffer } of files) {
    const card = page.getByRole('listitem', { name, exact: true });
    const result = await card.getByRole('link', { name: /^Download/ }).getAttribute('href');
    const [browser, app] = await page.evaluate(
      async ([data, url]) => {
        const pixelsOf = async (src: string) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          context?.drawImage(image, 0, 0);
          const pixels = context?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
          return { size: [canvas.width, canvas.height], pixels: [...pixels] };
        };
        const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
        return Promise.all([pixelsOf(URL.createObjectURL(new Blob([bytes]))), pixelsOf(url)]);
      },
      [buffer.toString('base64'), result ?? ''] as const,
    );
    expect(app.size, name).toEqual(browser.size);
    const total = app.pixels.reduce(
      (sum, value, i) => sum + Math.abs(value - (browser.pixels[i] ?? 0)),
      0,
    );
    expect(total / app.pixels.length, name).toBeLessThan(3);
  }
});
