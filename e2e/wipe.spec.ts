import type { Page } from '@playwright/test';
import { chooseTheme, expect, test, waitUntilSavedOffline } from './fixtures.ts';

/** One tool of each category. */
const TOOLS = ['Merge PDF', 'Compress PDF', 'Sign PDF', 'Protect PDF', 'Image converter'];

async function choose(page: Page, tool: string): Promise<void> {
  await page.getByRole('button', { name: 'All tools' }).click();
  await page.getByRole('link', { name: tool }).first().click();
}

interface Sweep {
  animation: Animation;
  /** The heading of the page when it began. */
  heading: string;
}

/** Stops each sweep at its start, until it is moved on, and notes what was on the page then. */
async function holdSweeps(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const sweeps: Sweep[] = [];
    Object.assign(window, { sweeps });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- it is called with its element
    const { animate } = Element.prototype;
    Element.prototype.animate = function (...how) {
      const animation = animate.apply(this, how);
      if (this.closest('.wipe') !== null) {
        animation.pause();
        sweeps.push({ animation, heading: document.querySelector('h1')?.textContent ?? '' });
      }
      return animation;
    };
  });
}

/** The latest sweep, at this time from its start. */
const moveTo = (page: Page, time: number) =>
  page.evaluate((time) => {
    const { sweeps } = window as unknown as { sweeps: Sweep[] };
    const sweep = sweeps.at(-1);
    if (sweep === undefined) throw new Error('no sweep');
    sweep.animation.currentTime = time;
    return { heading: sweep.heading, length: Number(sweep.animation.effect?.getTiming().duration) };
  }, time);
const count = (page: Page) =>
  page.evaluate(() => (window as unknown as { sweeps: Sweep[] }).sweeps.length);
const letGo = (page: Page) =>
  page.evaluate(() => {
    for (const { animation } of (window as unknown as { sweeps: Sweep[] }).sweeps) {
      animation.finish();
    }
  });

/** What is on the screen: how much of it is the sheet, and where that begins in each row. */
async function readSheet(page: Page) {
  const picture = (await page.screenshot()).toString('base64');
  return page.evaluate(async (picture) => {
    const bytes = Uint8Array.from(atob(picture), (one) => one.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const { width, height } = image;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, height];
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const sheet = document.querySelector('.wipe > i');
    if (context === null || sheet === null) throw new Error('no canvas');
    const style = getComputedStyle(sheet);
    const colors = [style.backgroundColor, style.borderLeftColor].map((color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const is = (at: number, color: number[] | undefined) =>
      [0, 1, 2].every((part) => Math.abs((data[at * 4 + part] ?? 0) - (color?.[part] ?? 0)) <= 4);
    let covered = 0;
    const starts: number[] = [];
    for (let y = 0; y < height; y++) {
      let start = width;
      for (let x = width - 1; x >= 0; x--) {
        const at = y * width + x;
        const plain = is(at, colors[0]);
        if (plain && start === x + 1) start = x;
        if (plain || is(at, colors[1])) covered++;
      }
      starts.push(start);
    }
    return { covered: covered / (width * height), starts, width };
  }, picture);
}

for (const [width, height] of [
  [360, 740],
  [768, 1024],
  [1440, 900],
] as const) {
  test(`the color is over a new page before anyone sees it, with a straight edge, at ${String(width)}px`, async ({
    page,
    browserName,
    consoleProblems,
  }) => {
    await page.setViewportSize({ width, height });
    await holdSweeps(page);
    await page.goto('/');
    await choose(page, 'Merge PDF');
    await expect.poll(() => count(page)).toBe(1);
    const { heading, length } = await moveTo(page, 0);
    // The page was there when it began, so nothing had waited for it.
    expect(heading).toMatch(/merge/i);
    expect(length).toBeLessThan(300);
    // All of it, but for the soft line between the sheet and its stripe.
    expect((await readSheet(page)).covered).toBeGreaterThan(0.998);

    await moveTo(page, 110);
    const { starts, width: right } = await readSheet(page);
    const [top = 0, bottom = 0] = [starts[0], starts.at(-1)];
    expect(top - bottom).toBeGreaterThan(starts.length * 0.15);
    const bend = starts.map((x, y) => x - (top + ((bottom - top) * y) / (starts.length - 1)));
    expect(Math.max(...bend.map(Math.abs))).toBeLessThan(2);
    // It is in the middle of the screen, and not just at a corner.
    expect(top).toBeLessThan(right);
    expect(bottom).toBeGreaterThan(0);

    await letGo(page);
    expect((await readSheet(page)).covered).toBeLessThan(0.6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    // WebKit says this for each screenshot that Playwright takes, and not to visitors.
    if (browserName === 'webkit') {
      expect(consoleProblems.filter((text) => !text.startsWith('Refused to apply'))).toEqual([]);
      consoleProblems.length = 0;
    }
  });
}

test('the new page can be used through the color', async ({ page }) => {
  await holdSweeps(page);
  await page.goto('/');
  await page.evaluate(() => {
    window.scrollTo(0, 600);
  });
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.tiles a[href="/merge"], a[href="/privacy"]')?.focus();
  });
  await choose(page, 'Merge PDF');
  await expect.poll(() => count(page)).toBe(1);
  await expect(page.locator('main')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Pressed for real, where it is on the screen, while the sheet is over all of it.
  const menu = page.getByRole('button', { name: 'All tools' });
  const box = await menu.boundingBox();
  if (box === null) throw new Error('no menu');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('searchbox')).toBeFocused();
  // The end of it changes neither.
  await letGo(page);
  await expect(page.getByRole('searchbox')).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
});

test('no tap is lost while one tool follows another', async ({ page }) => {
  await page.goto('/');
  // Fetched beforehand, so that they follow each other as fast as they can.
  for (const tool of ['Merge PDF', 'Compress PDF', 'Image converter']) await choose(page, tool);
  await expect(page.getByRole('heading', { level: 1, name: /convert/i })).toBeVisible();
  const box = await page.getByRole('button', { name: 'All tools' }).boundingBox();
  if (box === null) throw new Error('no menu');
  // The same button is in the same place on every page. Where does each press of it end up?
  await page.evaluate(() => {
    const hits: string[] = [];
    Object.assign(window, { hits });
    addEventListener(
      'click',
      (event) => {
        if (!event.isTrusted) return;
        event.stopImmediatePropagation();
        const button = (event.target as Element).closest('button');
        hits.push(button?.textContent.trim() ?? (event.target as Element).tagName);
      },
      { capture: true },
    );
    // From one page to the other and back for as long as the test presses.
    setInterval(() => {
      const back = location.pathname === '/merge' || location.pathname === '/compress';
      if (back) history.back();
      else history.forward();
    }, 450);
  });
  const presses = 60;
  for (let i = 0; i < presses; i++) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(15);
  }
  const hits = await page.evaluate(() => (window as unknown as { hits: string[] }).hits);
  expect(hits).toEqual(Array(presses).fill('All tools'));
});

for (const theme of ['light', 'dark'] as const) {
  test(`every category has a color of its own in ${theme} mode`, async ({ page }) => {
    await chooseTheme(page, theme);
    await holdSweeps(page);
    await page.goto('/');
    const colors = new Set<string>();
    for (const [i, tool] of TOOLS.entries()) {
      // Whoever goes on at once gets none.
      await page.waitForTimeout(450);
      await choose(page, tool);
      await expect.poll(() => count(page)).toBe(i + 1);
      colors.add(
        await page
          .locator('.wipe > i')
          .evaluate((sheet) => getComputedStyle(sheet).backgroundColor),
      );
      await letGo(page);
    }
    expect(colors.size).toBe(TOOLS.length);
  });
}

test('changing your mind quickly ends on the last page chosen, without more color', async ({
  page,
}) => {
  await holdSweeps(page);
  await page.goto('/');
  for (const [tool, path] of [
    ['Merge PDF', '/merge'],
    ['Compress PDF', '/compress'],
    ['Unlock PDF', '/unlock'],
  ] as const) {
    await choose(page, tool);
    await expect(page).toHaveURL(path);
  }
  await page.waitForTimeout(450);
  const before = await count(page);
  // Three in a row, from inside the page so that nothing is waited for in between.
  await page.evaluate(async () => {
    for (const step of [-1, -1, 1]) {
      history.go(step);
      await new Promise((done) => {
        addEventListener('popstate', done, { once: true });
      });
      await new Promise((done) => setTimeout(done, 60));
    }
  });
  await expect(page).toHaveURL(/\/compress$/);
  await expect(page.getByRole('heading', { level: 1, name: /compress/i })).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  expect((await count(page)) - before).toBeLessThanOrEqual(1);
  // And what is there is not covered by the one before.
  expect(
    await page.locator('.wipe > i').evaluate((sheet) => sheet.getBoundingClientRect().right),
  ).toBeLessThanOrEqual(0);
});

test('only another tool brings the color', async ({ page }) => {
  await holdSweeps(page);
  await page.goto('/presets');
  await page
    .getByRole('link', { name: /JEE Main/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/presets\/./);
  await expect(page.getByRole('heading', { level: 1, name: /JEE Main/ })).toBeVisible();
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /privacy/i })).toBeVisible();
  expect(await count(page)).toBe(0);
});

test('after a swipe that already moved the page, there is no second movement', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { get: () => true });
  });
  await holdSweeps(page);
  await page.goto('/');
  await choose(page, 'Merge PDF');
  await expect.poll(() => count(page)).toBe(1);
  await letGo(page);
  await page.waitForTimeout(450);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: /convert/i })).toBeVisible();
  expect(await count(page)).toBe(1);
});

test('with reduced motion the page changes at once, without the color', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdSweeps(page);
  await page.goto('/');
  await choose(page, 'Merge PDF');
  await expect(page.getByRole('heading', { level: 1, name: /merge/i })).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  expect(await count(page)).toBe(0);
});

test('the color sweeps smoothly on a CPU slowed six times', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  // Everything is slower here, including saving the app for offline use first.
  test.slow();
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await choose(page, 'Merge PDF');
  await expect(page.getByRole('heading', { level: 1, name: /merge/i })).toBeVisible();
  await page.waitForTimeout(500);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  // Back and forth, noting how long each frame takes for as long as the sheet is on its way.
  const runs = await page.evaluate(async () => {
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    const sheet = document.querySelector('.wipe > i');
    if (sheet === null) throw new Error('no sheet');
    const all: number[][] = [];
    for (let i = 0; i < 6; i++) {
      const frames: number[] = [];
      all.push(frames);
      if (i % 2 === 0) history.back();
      else history.forward();
      while (sheet.getAnimations().length === 0) await frame();
      let last = await frame();
      while (sheet.getAnimations().length > 0) {
        const now = await frame();
        frames.push(now - last);
        last = now;
      }
      await new Promise((done) => setTimeout(done, 500));
    }
    return all;
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const longest = runs.map((frames) => Math.max(...frames)).sort((a, b) => a - b);
  const report = `6x CPU, wipe: longest frames ${longest.map((ms) => ms.toFixed(1)).join(', ')}ms, ${String(runs.flat().length)} frames`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  // The browser moves the sheet by itself, so a frame in which the page is busy doesn't stop it.
  expect(longest[2]).toBeLessThan(51);
});
