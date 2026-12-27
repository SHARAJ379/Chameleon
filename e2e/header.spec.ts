import type { Locator, Page } from '@playwright/test';
import { chooseTheme, expect, test } from './fixtures.ts';

// The offline copy has no part in this, and saving it takes a while in every test.
test.use({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });

/** The colors of the sections of the home page, from top to bottom. The last one is always dark. */
const GROUNDS = ['jpg', 'png', 'avif', 'webp', 'pale', 'night'] as const;

const menu = (page: Page) => page.getByRole('button', { name: 'All tools' });
const popular = (page: Page) => page.getByRole('navigation', { name: 'Popular tools' });
const position = (page: Page) => page.evaluate(() => Math.round(scrollY));

/** What is painted behind the header and behind the section that it is over, and what is on both. */
const colors = (page: Page, ground: string) =>
  page.evaluate((ground) => {
    const read = (selector: string) => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`no ${selector}`);
      return [
        getComputedStyle(element, '::before').backgroundColor,
        getComputedStyle(element).color,
      ];
    };
    return { header: read('.site-header'), section: read(`.ground[data-ground="${ground}"]`) };
  }, ground);

/** Scrolls until the header is over the section of this color, and has taken its colors. */
async function scrollOver(page: Page, ground: (typeof GROUNDS)[number]): Promise<void> {
  const section = page.locator(`.ground[data-ground="${ground}"]`);
  await expect(section).toBeAttached();
  await expect
    .poll(async () => {
      await section.evaluate((element) => {
        scrollBy({ top: element.getBoundingClientRect().top + 200, behavior: 'instant' });
      });
      const { header, section: behind } = await colors(page, ground);
      return header.join() === behind.join();
    })
    .toBe(true);
}

/** Whether this is what the screen shows where it is, and not something else or nothing. */
const isOnTop = (element: Locator) =>
  element.evaluate((one) => {
    const { left, top, width, height } = one.getBoundingClientRect();
    return one.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });

/**
 * The contrast of these words with all that is painted behind them. Axe doesn't say, because the
 * header's color is on its `::before`.
 */
const contrast = (words: Locator) =>
  words.evaluate((element) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context === null) throw new Error('no canvas');
    const luminanceAfter = (...colors: string[]) => {
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
        const share = value / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const behind: string[] = [];
    for (let one: Element | null = element; one !== null; one = one.parentElement) {
      if (one.matches('header')) behind.unshift(getComputedStyle(one, '::before').backgroundColor);
      behind.unshift(getComputedStyle(one).backgroundColor);
    }
    const [paper, ink] = [
      luminanceAfter(...behind),
      luminanceAfter(getComputedStyle(element).color),
    ];
    return (Math.max(paper, ink) + 0.05) / (Math.min(paper, ink) + 0.05);
  });

for (const theme of ['light', 'dark'] as const) {
  test(`the tool menu opens over every section while scrolled, in ${theme} mode`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await chooseTheme(page, theme);
    await page.goto('/');
    const tools = page.getByRole('navigation', { name: 'Tools', exact: true });
    const search = page.getByRole('searchbox', { name: 'Search the tools' });
    for (const ground of GROUNDS) {
      await scrollOver(page, ground);
      const before = await position(page);
      await menu(page).click();
      await expect(search).toBeFocused();
      for (const part of [search, tools.getByRole('link', { name: /^Merge PDF/ })]) {
        expect(await isOnTop(part), ground).toBe(true);
      }
      // The pointer is still on the button, which has a color of its own then.
      for (const words of [
        page.locator('.header-name'),
        menu(page).getByText('tools'),
        popular(page).getByText('Compress'),
        tools.getByText('Merge PDF'),
      ]) {
        const name = `${ground}: ${await words.innerText()}`;
        expect(await contrast(words), name).toBeGreaterThanOrEqual(4.5);
      }
      await page.keyboard.press('Escape');
      await expect(search).toHaveCount(0);
      expect(await position(page), ground).toBe(before);
    }
    await menu(page).click();
    await tools.getByRole('link', { name: /^Merge PDF/ }).click();
    await expect(page).toHaveURL('/merge');
    await expect.poll(() => position(page)).toBe(0);
  });
}

for (const path of ['/', '/compress']) {
  test(`a small scroll from the top stays where it ends on ${path}`, async ({ page }) => {
    // Room to scroll on a page that is short, too.
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const distance of [4, 10, 13, 16, 20, 24, 40]) {
      const seen = await page.evaluate(async (distance) => {
        const [header, main] = [document.querySelector('header'), document.querySelector('main')];
        if (header === null || main === null) throw new Error('no header or no page');
        const frames = async (count: number) => {
          for (let i = 0; i < count; i++) await new Promise((done) => requestAnimationFrame(done));
        };
        const place = () => main.getBoundingClientRect().top + scrollY;
        scrollTo({ top: 0, behavior: 'instant' });
        await frames(4);
        const [top, height] = [place(), header.offsetHeight];
        let changes = 0;
        const watch = new MutationObserver((all) => (changes += all.length));
        watch.observe(header, { attributeFilter: ['data-scrolled'] });
        scrollBy({ top: distance, behavior: 'instant' });
        await frames(20);
        watch.disconnect();
        const lower = height - header.offsetHeight;
        return { at: scrollY, moved: Math.round(place() - top), changes, lower };
      }, distance);
      const small = distance > 8;
      expect(seen, `${String(distance)}px`).toEqual({
        at: distance,
        moved: 0,
        changes: small ? 1 : 0,
        lower: small ? 16 : 0,
      });
    }
  });
}

test('a new theme changes the scrolled header along with the page', async ({ page }) => {
  await page.goto('/');
  const theme = page.getByRole('button', { name: /^Switch to/ });
  for (const ground of GROUNDS) {
    await scrollOver(page, ground);
    for (const name of ['the other theme', 'and back']) {
      const { header: old } = await colors(page, ground);
      await theme.click();
      // The page fades to it. The header must end up the same, without any more scrolling.
      await expect
        .poll(async () => {
          const { header, section } = await colors(page, ground);
          return { matches: header.join() === section.join(), changed: header[0] !== old[0] };
        }, `${ground}, ${name}`)
        .toEqual({ matches: true, changed: true });
    }
  }
});

test('the row fits at every width, with room after the name', async ({ page }) => {
  await page.goto('/compress');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [
    320, 336, 345, 351, 352, 360, 414, 767, 768, 1023, 1024, 1151, 1152, 1280, 1920,
  ]) {
    await page.setViewportSize({ width, height: 800 });
    const { gap, past, wider } = await page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector(selector);
        if (element === null) throw new Error(`no ${selector}`);
        return element.getBoundingClientRect();
      };
      return {
        gap: box('.header-menu').left - box('.header-name').right,
        past: box('.header-end').right - box('.site-header').right,
        wider: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(gap, `${String(width)}px`).toBeGreaterThanOrEqual(16);
    expect(past, `${String(width)}px`).toBeLessThan(0.5);
    expect(wider, `${String(width)}px`).toBeLessThanOrEqual(0);
  }
});

test('nothing in the header moves the page when the keyboard gets to it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await scrollOver(page, 'png');
  const before = await position(page);
  const controls = page.getByRole('banner').locator('a:visible, button:visible');
  await expect(controls).toHaveCount(9);
  for (const control of await controls.all()) {
    await control.focus();
    // Safari scrolls a moment later.
    await page.waitForTimeout(100);
    expect(await position(page), await control.innerText()).toBe(before);
  }
});

test('the link that skips to the content is in front of the header', async ({ page }) => {
  await page.goto('/compress');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await expect(skip).toBeInViewport({ ratio: 1 });
  expect(await isOnTop(skip)).toBe(true);
});

test('what the keyboard gets to is not behind the header', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  // Back up through the page, where the next thing is above the screen or near its top.
  await page.getByRole('contentinfo').getByRole('link').last().focus();
  const focused = () =>
    page.evaluate(() => {
      const one = document.activeElement;
      const header = document.querySelector('header');
      if (one === null || header === null) throw new Error('nothing has the focus');
      const [{ top, bottom }, start] = [one.getBoundingClientRect(), header.offsetHeight];
      const name = header.contains(one) ? 'header' : one.textContent.trim().slice(0, 40);
      return { name, clear: top >= start - 0.5, seen: bottom > start };
    });
  let steps = 0;
  for (; steps < 60; steps++) {
    await page.keyboard.press('Shift+Tab');
    const { name } = await focused();
    if (name === 'header') break;
    // Firefox leaves the page alone for what it shows in part, at every edge of the screen.
    const found = browserName === 'firefox' ? 'seen' : 'clear';
    await expect.poll(async () => (await focused())[found], name).toBe(true);
  }
  // Safari only stops at buttons and fields, unless a person sets it to do more.
  expect(steps).toBeGreaterThan(browserName === 'webkit' ? 5 : 30);
});

test('one leaf marks the open tool, and slides to the next one', async ({ page }) => {
  await page.goto('/compress');
  const leaf = page.locator('.header-marker i');
  /** How far the middle of the leaf is from the middle of this link. */
  const apart = async (name: string) => {
    const [a, b] = [await leaf.boundingBox(), await popular(page).getByText(name).boundingBox()];
    if (a === null || b === null) throw new Error('no leaf or no link');
    return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2));
  };
  await expect.poll(() => apart('Compress')).toBeLessThan(1);
  await popular(page).getByRole('link', { name: 'Sign' }).click();
  await expect(page).toHaveURL('/sign');
  await expect.poll(() => apart('Sign')).toBeLessThan(1);
  await expect(leaf).toHaveCount(1);
  // A tool that has no link there.
  await menu(page).click();
  await page.getByRole('link', { name: /^Unlock PDF/ }).click();
  await expect(page).toHaveURL('/unlock');
  await expect(leaf).toHaveCount(0);
});

test('Pip in the logo blinks and looks toward the mouse, but not with reduced motion', async ({
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.goto('/compress');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const pupils = page.locator(".header-logo [data-part$='Pupil']");
  const eyes = page.locator(".header-logo [data-part$='Eye']");
  await expect(pupils).toHaveCount(2);
  const look = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.clock.runFor(100);
    return pupils.evaluateAll((all) =>
      all.map((one) => (one as SVGElement).style.translate.split(' ').map(parseFloat)),
    );
  };
  const blinking = async (wait: number) => {
    await page.clock.runFor(wait);
    return eyes.evaluateAll((all) => all.filter((one) => one.getAnimations().length > 0).length);
  };

  for (const [x = 0, y = 0] of await look(1200, 700)) {
    expect(x).toBeGreaterThan(5);
    expect(y).toBeGreaterThan(3);
  }
  const last = await look(2, 2);
  for (const [x = 0, y = 0] of last) {
    expect(x).toBeLessThan(-5);
    expect(y).toBeLessThan(-3);
  }
  expect(await blinking(5000)).toBe(2);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => blinking(0)).toBe(0);
  expect(await blinking(11_000)).toBe(0);
  expect(await look(1200, 700)).toEqual(last);
});
