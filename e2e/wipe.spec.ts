import type { Page } from '@playwright/test';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';

const SCENE = 'src/engine/fixtures/scene.png';

/** Chooses a tool from the menu, from inside the page so that nothing is waited for in between. */
async function choose(page: Page, tool: string): Promise<void> {
  // The app may still be on its way after the page has loaded.
  await expect(page.getByRole('button', { name: 'All tools' })).toBeVisible();
  await page.evaluate((name) => {
    const button = (text: string) =>
      [...document.querySelectorAll('nav button')].find((each) => each.textContent.includes(text));
    (button('All tools') as HTMLElement).click();
    return new Promise<void>((done, failed) => {
      requestAnimationFrame(() => {
        const links = [...document.querySelectorAll<HTMLElement>('nav a')];
        const link = links.find((each) => each.querySelector('span')?.textContent === name);
        if (link === undefined) failed(new Error(`No tool is called ${name}`));
        link?.click();
        done();
      });
    });
  }, tool);
}

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { level: 1, name });

interface Work {
  wipes: number;
  playing: boolean;
  length: number;
  color: string;
}

/** Counts wipes, and stops each one halfway until it is let go. */
async function holdWipes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const work = { wipes: 0, playing: false, length: 0, color: '' };
    Object.assign(window, { work });
    if (!('startViewTransition' in document)) return;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      work.wipes++;
      const wipe = start(update);
      wipe.ready
        .then(() => {
          const [sweep] = document
            .getAnimations()
            .filter((each) => (each as CSSAnimation).animationName === 'wipe');
          if (sweep === undefined) return;
          work.playing = true;
          work.length = Number(sweep.effect?.getComputedTiming().endTime);
          work.color = getComputedStyle(
            document.documentElement,
            '::view-transition',
          ).backgroundImage;
          sweep.pause();
          sweep.currentTime = 140;
        })
        .catch(() => undefined);
      return wipe;
    };
  });
}
const work = (page: Page) => page.evaluate(() => (window as unknown as { work: Work }).work);
const letGo = (page: Page) =>
  page.evaluate(() => {
    for (const each of document.getAnimations()) {
      if ((each as CSSAnimation).animationName === 'wipe') each.finish();
    }
  });
const isSupported = (page: Page) => page.evaluate(() => 'startViewTransition' in document);

test('a new page is there, focused and ready for a tap while the wipe still plays', async ({
  page,
}) => {
  await holdWipes(page);
  await page.goto('/');
  test.skip(!(await isSupported(page)), 'This browser has no view transitions');
  await page.evaluate(() => {
    window.scrollTo(0, 600);
  });
  await choose(page, 'Merge PDF');
  await expect.poll(async () => (await work(page)).playing).toBe(true);
  const { length, color } = await work(page);
  expect(length).toBeLessThan(300);
  expect(color).toContain('oklch(0.78 0.165 150)');

  await expect(heading(page, /merge/i)).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Pressed for real, where it is on the screen, with the wipe stopped on top of it.
  const menu = page.getByRole('button', { name: 'All tools' });
  const box = await menu.boundingBox();
  if (box === null) throw new Error('no menu');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('searchbox')).toBeFocused();
  // The end of the wipe changes neither.
  await letGo(page);
  await expect(page.getByRole('searchbox')).toBeFocused();
  expect((await work(page)).wipes).toBe(1);
});

test('open files are still there after a visit to another tool', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(SCENE);
  await expect(page.getByRole('listitem', { name: 'scene.png' })).toBeVisible();
  await choose(page, 'Compress PDF');
  await expect(heading(page, /compress/i)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('listitem', { name: 'scene.png' })).toBeVisible();
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await expect(page.getByText('1 of 1 converted')).toBeVisible();
});

test('changing your mind quickly ends on the last page chosen', async ({ page }) => {
  await page.goto('/');
  // Fetched beforehand, so that they follow each other as fast as they can.
  for (const tool of ['Merge PDF', 'Compress PDF', 'Unlock PDF']) {
    await choose(page, tool);
    await expect(page.locator('nav b')).toHaveText(tool);
  }
  await choose(page, 'Merge PDF');
  await choose(page, 'Compress PDF');
  await choose(page, 'Unlock PDF');
  await expect(page).toHaveURL(/\/unlock$/);
  await expect(heading(page, /unlock/i)).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  await page.goBack();
  await expect(heading(page, /compress/i)).toBeVisible();
  await page.goForward();
  await expect(heading(page, /unlock/i)).toBeVisible();
});

test('nothing is saved in the browser for it', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Merge PDF');
  await expect(heading(page, /merge/i)).toBeVisible();
  await page.reload();
  await expect(heading(page, /merge/i)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.length + localStorage.length)).toBe(0);
});

test('with reduced motion the page changes at once, without a wipe', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdWipes(page);
  await page.goto('/');
  await choose(page, 'Merge PDF');
  await expect(heading(page, /merge/i)).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  expect((await work(page)).wipes).toBe(0);
});

test('browsers without view transitions change the page at once', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Document.prototype as Partial<Document>).startViewTransition;
  });
  await page.goto('/');
  expect(await isSupported(page)).toBe(false);
  await choose(page, 'Merge PDF');
  await expect(heading(page, /merge/i)).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
});

test('the wipe is smooth on a CPU slowed six times', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  // Everything is slower here, including saving the app for offline use first.
  test.slow();
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await choose(page, 'Merge PDF');
  await expect(heading(page, /merge/i)).toBeVisible();
  await page.waitForTimeout(500);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  // Back and forth, noting how long each frame takes for as long as the band is on its way.
  const runs = await page.evaluate(async () => {
    const start = document.startViewTransition.bind(document);
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    const all: number[][] = [];
    for (let i = 0; i < 5; i++) {
      const frames: number[] = [];
      all.push(frames);
      await new Promise<void>((done, failed) => {
        document.startViewTransition = (update) => {
          const wipe = start(update);
          let playing = true;
          void wipe.finished.then(() => {
            playing = false;
          });
          wipe.ready
            .then(async () => {
              let last = await frame();
              while (playing) {
                const now = await frame();
                frames.push(now - last);
                last = now;
              }
              done();
            })
            .catch(failed);
          return wipe;
        };
        if (i % 2 === 0) history.back();
        else history.forward();
      });
      await new Promise((done) => setTimeout(done, 300));
    }
    return all;
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const longest = runs.map((frames) => Math.max(...frames)).sort((a, b) => a - b);
  const report = `6x CPU, wipe: longest frames ${longest.map((ms) => ms.toFixed(1)).join(', ')}ms, ${String(runs.flat().length)} frames`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  expect(longest[2]).toBeLessThan(51);
});
