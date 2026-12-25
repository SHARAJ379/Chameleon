import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { preview } from 'vite';
import { integrityOf } from '../build/integrity.ts';
import { coveredAt, expect, test, waitUntilSavedOffline } from './fixtures.ts';

/** A copy of the site on a server of its own, which can be changed as if publishing. */
async function site(outDir: string) {
  await cp('dist', outDir, { recursive: true });
  const server = await preview({
    build: { outDir },
    preview: { port: 0, host: 'localhost' },
    logLevel: 'silent',
  });
  const index = join(outDir, 'index.html');
  const old = await readFile(index, 'utf8');
  const next = replace(old, /<html /, '<html data-version="2" ');
  return {
    server,
    url: server.resolvedUrls?.local[0] ?? '',
    /** The list of files to save for offline use, which is how the browser spots a new version. */
    publishList: async () => {
      const list = join(outDir, 'sw.js');
      const entry = /(url:"index\.html",revision:")[^"]+(",integrity:")[^"]+/;
      const before = await readFile(list, 'utf8');
      await writeFile(list, replace(before, entry, `$1version-2$2${integrityOf(next)}`));
    },
    publishPage: () => writeFile(index, next),
  };
}

function replace(text: string, pattern: RegExp, replacement: string): string {
  const after = text.replace(pattern, replacement);
  expect(after).not.toBe(text);
  return after;
}

const offer = (page: Page) => page.getByText('A new version is ready.');

test('offers a new version, and switches only when asked', async ({ page }, testInfo) => {
  const { server, url, publishList, publishPage } = await site(testInfo.outputPath('site'));
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
    await publishPage();
    await publishList();

    await page.reload();
    await expect(offer(page)).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-version', '2');

    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-version', '2');
    await expect(offer(page)).toBeHidden();
  } finally {
    await server.close();
  }
});

test('updating one tab doesn’t reload another that has a file open', async ({
  page,
  context,
}, testInfo) => {
  const { server, url, publishList, publishPage } = await site(testInfo.outputPath('site'));
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
    const [busy, idle] = [await context.newPage(), await context.newPage()];
    await publishPage();
    await publishList();
    for (const tab of [busy, idle]) {
      await tab.goto(url);
      await expect(offer(tab)).toBeVisible();
    }
    await busy.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.jpg');
    await expect(busy.getByText('scene.jpg').first()).toBeVisible();
    await expect(offer(busy)).toContainText('Reloading clears these files.');

    await page.reload();
    await expect(offer(page)).toBeVisible();
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-version', '2');
    // With nothing to lose, a tab simply follows.
    await expect(idle.locator('html')).toHaveAttribute('data-version', '2');

    await busy.waitForTimeout(1000);
    await expect(busy.locator('html')).not.toHaveAttribute('data-version', '2');
    await expect(busy.getByText('scene.jpg').first()).toBeVisible();
    // Its own button still works, once the person is ready.
    await busy.getByRole('button', { name: 'Reload' }).click();
    await expect(busy.locator('html')).toHaveAttribute('data-version', '2');
  } finally {
    await server.close();
  }
});

// On its own, because changing the size of the window six times takes a while in WebKit.
test('with a file open, the offer of a new version never covers Convert', async ({
  page,
}, testInfo) => {
  const { server, url, publishList, publishPage } = await site(testInfo.outputPath('site'));
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
    await publishPage();
    await publishList();
    await page.reload();
    await expect(offer(page)).toBeVisible();
    await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.jpg');
    // With a file open the message is in the page.
    await expect(offer(page)).toContainText('Reloading clears these files.');
    const convert = page.getByRole('button', { name: /^Convert 1 file/ });
    await expect(convert).toBeEnabled();
    for (const open of ['false', 'true']) {
      const row = page.getByRole('button', { name: /^File size and settings/ });
      if ((await row.getAttribute('aria-expanded')) !== open) await row.click();
      for (const [width, height] of [
        [360, 640],
        [740, 360],
        [1280, 720],
      ] as const) {
        await page.setViewportSize({ width, height });
        expect(await coveredAt(convert), `${String(width)}×${String(height)}`).toEqual([]);
      }
    }
  } finally {
    await server.close();
  }
});

test('never saves a mix of two versions', async ({ page, consoleProblems }, testInfo) => {
  const { server, url, publishList, publishPage } = await site(testInfo.outputPath('site'));
  const savedPages = () =>
    page.evaluate(async () => {
      const found: boolean[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          if (new URL(request.url).pathname !== '/index.html') continue;
          const text = await (await cache.match(request))?.text();
          found.push(text?.includes('data-version="2"') ?? false);
        }
      }
      return found;
    });
  const update = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update().catch(() => undefined);
      const next = registration.installing;
      if (next === null) return registration.waiting?.state ?? 'none';
      return new Promise<string>((resolve) => {
        next.addEventListener('statechange', () => {
          resolve(next.state);
        });
      });
    });
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);

    // Halfway through publishing: the new list is up, but the page is still the old one.
    await publishList();
    expect(await update()).toBe('redundant');
    expect(await savedPages()).toEqual([false]);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(offer(page)).toBeHidden();

    await publishPage();
    await expect.poll(update, { timeout: 15_000 }).toBe('installed');
    await expect(offer(page)).toBeVisible();
    // Browsers report the refused file in the console.
    consoleProblems.length = 0;
  } finally {
    await server.close();
  }
});
