import type { Page, Route } from '@playwright/test';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';

const ENTRY = /\/assets\/index-[\w-]+\.js$/;
const MERGE = /\/assets\/merge-page-[\w-]+\.js$/;

const MISSING = { status: 404, contentType: 'text/html', body: '<!doctype html>Not found' };
/** What the host used to send for a missing file. */
const WRONG = { status: 200, contentType: 'text/html', body: '<!doctype html><p>Home</p>' };

const message = (page: Page) => page.getByTestId('recover');
const openMerge = async (page: Page) => {
  await page.getByRole('button', { name: /All tools/ }).click();
  await page
    .getByRole('navigation', { name: 'Tools' })
    .getByRole('link', { name: /^Merge PDF/ })
    .click();
};

/** Counts how often the page is loaded. */
function countLoads(page: Page): { count: number } {
  const loads = { count: 0 };
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads.count++;
  });
  return loads;
}

/** Only the browser's own script requests fail, as if the server answered checks from elsewhere. */
const failScripts = (route: Route) =>
  route.request().resourceType() === 'script' ? route.fulfill(MISSING) : route.continue();

test.describe('when part of the app is missing', () => {
  // Without the offline copy, so that every request reaches the test's own answers.
  test.use({ serviceWorkers: 'block' });

  // The browser reports each missing file in the console. Only those reports are expected.
  test.afterEach(({ consoleProblems }) => {
    const others = consoleProblems.filter(
      (text) => !/404|MIME|module script|\/assets\/|preload|bounce tracker/i.test(text),
    );
    consoleProblems.length = 0;
    expect(others).toEqual([]);
  });

  for (const [name, answer] of [
    ['a 404', MISSING],
    ['a page instead of a script', WRONG],
  ] as const) {
    test(`a first visit recovers by itself when the main script is ${name}`, async ({
      page,
      context,
    }) => {
      const loads = countLoads(page);
      // Until the page is loaded again. Firefox asks for a script more than once.
      await page.route(ENTRY, (route) =>
        loads.count === 1 && route.request().resourceType() === 'script'
          ? route.fulfill(answer)
          : route.continue(),
      );
      await page.goto('/privacy?from=a-link');
      await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
      expect(loads.count).toBe(2);
      await expect(message(page)).toHaveCount(0);

      // Nothing was stored to do that, not even in the address.
      expect(new URL(page.url()).search).toBe('?from=a-link');
      expect(await context.cookies()).toEqual([]);
      expect(
        await page.evaluate((): unknown => [localStorage.length, sessionStorage.length]),
      ).toEqual([0, 0]);
    });
  }

  test('reloads once at most, then asks, without the app', async ({ page }) => {
    const loads = countLoads(page);
    await page.route(ENTRY, failScripts);
    await page.goto('/');
    await expect(message(page)).toContainText('couldn’t load completely');
    expect(loads.count).toBe(2);
    // Long enough for another reload, had there been one.
    await page.waitForTimeout(4000);
    expect(loads.count).toBe(2);

    // Asking again must not start a loop either.
    await message(page).getByRole('button', { name: 'Reload' }).click();
    await expect.poll(() => loads.count).toBe(3);
    await expect(message(page)).toBeVisible();
    await page.waitForTimeout(4000);
    expect(loads.count).toBe(3);

    await page.unroute(ENTRY);
    await message(page).getByRole('button', { name: 'Reload' }).click();
    await expect(page.getByRole('button', { name: /All tools/ })).toBeVisible();
    await expect(message(page)).toHaveCount(0);
  });

  test('doesn’t spend its one reload while the server still lacks the file', async ({ page }) => {
    const loads = countLoads(page);
    await page.route(ENTRY, (route) => route.fulfill(MISSING));
    await page.goto('/');
    await expect(message(page)).toBeVisible({ timeout: 15_000 });
    expect(loads.count).toBe(1);
  });

  test('a missing tool is recovered, and the reload leads to that tool', async ({ page }) => {
    const loads = countLoads(page);
    await page.route(MERGE, (route) =>
      loads.count === 1 ? route.fulfill(MISSING) : route.continue(),
    );
    await page.goto('/');
    await openMerge(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Merge PDF' })).toBeVisible();
    await expect(page).toHaveURL('/merge');
    expect(loads.count).toBe(2);
  });

  test('a tool that stays missing is recovered from once, then asked about', async ({ page }) => {
    const loads = countLoads(page);
    await page.route(MERGE, (route) => route.fulfill(MISSING));
    await page.goto('/merge');
    await expect(message(page)).toContainText('couldn’t load completely');
    await page.waitForTimeout(4000);
    expect(loads.count).toBe(2);
  });

  const work: [name: string, address: string, start: (page: Page) => Promise<void>][] = [
    [
      'a picture is open',
      '/',
      async (page) => {
        await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.jpg');
        await expect(page.getByText('scene.jpg').first()).toBeVisible();
      },
    ],
    [
      'a result isn’t saved yet',
      '/',
      async (page) => {
        await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.jpg');
        await page.getByRole('button', { name: 'Convert 1 file to WebP' }).click();
        await expect(page.getByText('1 of 1 converted')).toBeVisible({ timeout: 60_000 });
      },
    ],
    [
      'a PDF is open',
      '/protect',
      async (page) => {
        await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/pdf/text.pdf');
        await expect(page.getByText('3 pages').first()).toBeVisible({ timeout: 30_000 });
      },
    ],
    [
      'a signature is drawn',
      '/signature',
      async (page) => {
        const pad = page.getByTestId('signature-pad');
        await pad.scrollIntoViewIfNeeded();
        const box = await pad.boundingBox();
        if (box === null) throw new Error('No signature pad');
        await page.mouse.move(box.x + 20, box.y + 20);
        await page.mouse.down();
        await page.mouse.move(box.x + 90, box.y + 60);
        await page.mouse.up();
        await expect(page.getByRole('button', { name: 'Use this signature' })).toBeEnabled();
      },
    ],
    [
      'something is typed',
      '/presets',
      async (page) => {
        await page.getByRole('searchbox').first().fill('neet');
      },
    ],
  ];
  for (const [name, address, start] of work) {
    test(`never reloads by itself when ${name}`, async ({ page }) => {
      const loads = countLoads(page);
      await page.route(MERGE, (route) =>
        loads.count === 1 ? route.fulfill(MISSING) : route.continue(),
      );
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const title = await page.getByRole('heading', { level: 1 }).innerText();
      await start(page);
      await openMerge(page);

      await expect(message(page)).toContainText('What you have open is still here');
      await page.waitForTimeout(3500);
      expect(loads.count).toBe(1);
      // The page itself is still there too, not replaced by an error.
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page).toHaveURL(address);

      await message(page).getByRole('button', { name: 'Reload' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Merge PDF' })).toBeVisible();
      expect(loads.count).toBe(2);
    });
  }

  test('the message fits a small screen and doesn’t hide the end of the page', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.route(MERGE, (route) => route.fulfill(MISSING));
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.jpg');
    await openMerge(page);
    await expect(message(page)).toBeVisible();
    // The lower part of the home page comes a moment later. Before that, its end isn't the end.
    await expect(page.getByRole('heading', { name: 'Questions' })).toBeAttached();
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const last = page.getByRole('link', { name: 'Third-party licenses' });
    const [link, box] = [await last.boundingBox(), await message(page).boundingBox()];
    expect(link !== null && box !== null && link.y + link.height <= box.y).toBe(true);
    expect(box?.width).toBe(360);

    // From the settings, Convert is in reach right above it, also on a phone on its side.
    const row = page.getByRole('button', { name: /^File size and settings/ });
    await row.click();
    for (const [width, height] of [
      [360, 640],
      [740, 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      await row.evaluate((element) => {
        element.scrollIntoView({ block: 'start' });
      });
      const convert = await page.getByRole('button', { name: /^Convert 1 file/ }).boundingBox();
      const below = await message(page).boundingBox();
      if (convert === null || below === null) throw new Error('no button or no message');
      expect(convert.y).toBeGreaterThan(0);
      expect(convert.y + convert.height).toBeLessThanOrEqual(below.y);
    }
  });
});

test('a damaged offline copy is dropped, and the app comes back', async ({
  page,
  consoleProblems,
}) => {
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (!/\/assets\/index-[\w-]+\.js$/.test(request.url)) continue;
        await cache.put(
          request,
          new Response('<p>Home</p>', { headers: { 'Content-Type': 'text/html' } }),
        );
      }
    }
  });
  await page.reload();
  // That was a reload already, so it asks.
  await message(page).getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitUntilSavedOffline(page);
  consoleProblems.length = 0;
});
