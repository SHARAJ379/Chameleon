import type { Page } from '@playwright/test';
import { chooseTheme, expect, test, waitUntilSavedOffline } from './fixtures.ts';
import { pieces, wordsOnDrawings } from './pixels.ts';

/*
 * How Pip travels down the home page. home.spec.ts checks the same page with reduced motion, where
 * all of it stands still.
 */

const PHONE = { width: 360, height: 740 };
const TALL = { width: 820, height: 1180 };
const DESKTOP = { width: 1440, height: 900 };

async function open(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto('/');
  await expect(page.locator('.grounds[data-motion]')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

/** Makes the browser say that it can't tie an animation to the scrolling. */
async function withoutTimelines(page: Page) {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (condition: string) => !condition.includes('timeline') && supports(condition);
  });
}

/** Scrolls to a part of the story: at 0 the picture stops on the screen, at 1 it moves on. */
async function toStory(page: Page, share: number) {
  await page.evaluate(async (share) => {
    const story = document.querySelector<HTMLElement>('.story');
    const stage = document.querySelector<HTMLElement>('.stage');
    if (story === null || stage === null) throw new Error('no story');
    const start =
      story.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(stage).top);
    scrollTo({
      top: start + share * (story.offsetHeight - stage.offsetHeight),
      behavior: 'instant',
    });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, share);
}

/** How visible each step of the story is: Pip, and the words. */
function steps(page: Page) {
  return page.evaluate(() => {
    const shown = (one: Element | null | undefined) => {
      let opacity = one?.checkVisibility() === true ? 1 : 0;
      for (let at = one ?? null; at !== null; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return Math.round(opacity * 100) / 100;
    };
    const all = [...document.querySelectorAll('.story li')];
    return {
      pips: all.map((step) =>
        shown([...step.querySelectorAll('.perched')].find((one) => one.checkVisibility())),
      ),
      words: all.map((step) => shown(step.querySelector('h3'))),
      photos: ['.photo-before', '.photo-after'].map((one) => shown(document.querySelector(one))),
    };
  });
}

for (const { size, motion } of [
  ...[PHONE, { width: 640, height: 900 }, { width: 768, height: 1024 }, TALL, DESKTOP].map(
    (size) => ({ size, motion: 'scroll' }),
  ),
  ...[PHONE, TALL].map((size) => ({ size, motion: 'steps' })),
]) {
  test(`Pip is in one place at a time, and never on a word, at ${String(size.width)}px (${motion})`, async ({
    page,
  }) => {
    test.slow();
    if (motion === 'steps') await withoutTimelines(page);
    await open(page, size);
    await expect(page.locator('.traveler > svg').first()).toBeAttached();
    const found = await page.evaluate(async () => {
      const frames = () =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const steps = document.querySelector('.grounds[data-motion="steps"]') !== null;
      // Pip can't be clicked, and then the browser wouldn't say where he is.
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '* { pointer-events: none !important }' +
          '.camouflaged svg :is(path, circle, ellipse) { pointer-events: visiblePainted !important }',
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      const opacity = (one: Element) => {
        let product = one.checkVisibility({ visibilityProperty: true }) ? 1 : 0;
        for (let at: Element | null = one; at !== null; at = at.parentElement) {
          product *= Number(getComputedStyle(at).opacity);
        }
        return product;
      };
      /** What the edges of the screen and of the section leave of him. */
      const box = (pip: Element) => {
        const { left, right, top, bottom } = pip.getBoundingClientRect();
        const way = pip.closest('.way')?.getBoundingClientRect();
        return {
          left,
          right: Math.min(right, innerWidth),
          top: Math.max(top, way?.top ?? 0, 0),
          bottom: Math.min(bottom, way?.bottom ?? innerHeight, innerHeight),
        };
      };
      const words: Text[] = [];
      const grounds = document.querySelector('.grounds');
      if (grounds === null) throw new Error('nothing below the converter');
      const walk = document.createTreeWalker(grounds, NodeFilter.SHOW_TEXT);
      while (walk.nextNode() !== null) {
        const word = walk.currentNode as Text;
        if (word.data.trim() !== '' && word.parentElement?.checkVisibility() === true)
          words.push(word);
      }
      const pips = [...grounds.querySelectorAll('.camouflaged, .nap > svg')];
      const covered = new Set<string>();
      const twice: number[] = [];
      const missing: number[] = [];
      const first = grounds.getBoundingClientRect().top + scrollY - innerHeight * 0.3;
      const end = document.documentElement.scrollHeight - innerHeight;
      for (let y = first; y < end; y += 47) {
        scrollTo({ top: y, behavior: 'instant' });
        await frames();
        // What follows a step takes a moment, and only where it leads to counts.
        for (let round = 0; steps && round < 3; round++) {
          await frames();
          for (const animation of document.getAnimations()) {
            const { endTime } = animation.effect?.getComputedTiming() ?? {};
            if (animation.playState === 'running' && endTime !== Infinity) animation.finish();
          }
        }
        const places = new Map<unknown, number>();
        const seen = pips.flatMap((pip) => {
          const at = box(pip);
          const visible = opacity(pip);
          if (at.bottom - at.top < 4 || at.right - at.left < 4 || visible < 0.02) return [];
          // The pieces of the one on the branch are one Pip, and so are the copies in the story.
          const place = pip.closest('.way') === null ? pip.closest('.seat, li, .nap') : 'branch';
          places.set(place, Math.max(places.get(place) ?? 0, visible));
          return [at];
        });
        const shares = [...places.values()].sort((a, b) => b - a);
        // Where he leaves the branch, one fades while the other appears.
        if ((shares[1] ?? 0) > 0.5) twice.push(Math.round(y));
        if (shares.reduce((sum, share) => sum + share, 0) < 0.25) missing.push(Math.round(y));
        for (const word of words) {
          const range = document.createRange();
          range.selectNodeContents(word);
          for (const { left, right, top, bottom, height } of range.getClientRects()) {
            const near = seen.some(
              (at) => left < at.right && right > at.left && top < at.bottom && bottom > at.top,
            );
            if (!near) continue;
            for (let x = left + 1; x < right; x += 3) {
              for (const part of [0.3, 0.55, 0.8]) {
                // The page itself is always one of them.
                const over = document.elementsFromPoint(x, top + height * part);
                const pip = over.find((one) => one.closest('.camouflaged') !== null);
                if (pip !== undefined && opacity(pip) > 0.1) {
                  covered.add(word.data.trim().slice(0, 40));
                }
              }
            }
          }
        }
      }
      return { covered: [...covered], twice, missing };
    });
    expect(found).toEqual({ covered: [], twice: [], missing: [] });
  });
}

test('at every width, both eyes are on the screen, and the lines end before Pip on the branch', async ({
  page,
}) => {
  await open(page, PHONE);
  await expect(page.locator('.traveler > svg').first()).toBeAttached();
  // He and the pictures as they look beside each other. What hasn't come in yet can't be seen, and
  // WebKit goes on measuring it where it was before the window changed its size.
  await page.evaluate(() => {
    const finished = new CSSStyleSheet();
    finished.replaceSync(`
      .traveler > svg { display: block !important; }
      .moves { animation: none !important; }
    `);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, finished];
  });
  const wrong: string[] = [];
  for (let width = 320; width <= 1600; width += 8) {
    await page.setViewportSize({ width, height: 800 });
    const found = await page.evaluate(() => {
      const edge = document.documentElement.clientWidth;
      const boxes = (which: string) =>
        [...document.querySelectorAll(which)]
          .map((one) => one.getBoundingClientRect())
          .filter((box) => box.width > 0);
      const eyes = boxes('.traveler :is([data-part="leftEye"], [data-part="rightEye"])');
      const reach = Math.min(...eyes.map(({ left }) => left));
      const cut = Math.max(...eyes.map(({ right }) => right)) > edge ? ['an eye'] : [];
      const grounds = document.querySelector('.grounds');
      if (grounds === null || eyes.length === 0) throw new Error('no Pip');
      const walk = document.createTreeWalker(grounds, NodeFilter.SHOW_TEXT);
      while (walk.nextNode() !== null) {
        const word = walk.currentNode as Text;
        const parent = word.parentElement;
        // He doesn't climb past the sizes in the story, and not through the last section.
        if (word.data.trim() === '' || parent?.checkVisibility() !== true) continue;
        if (parent.closest('.story-size, [data-ground="night"]') !== null) continue;
        const range = document.createRange();
        range.selectNodeContents(word);
        const end = Math.max(...[...range.getClientRects()].map(({ right }) => right));
        if (end > reach + 0.5) cut.push(word.data.trim().slice(0, 40));
      }
      return cut;
    });
    wrong.push(...found.map((what) => `${what} at ${String(width)}px`));
  }
  expect(wrong).toEqual([]);
});

test('only the sections near the screen have a climbing Pip', async ({ page }) => {
  await open(page, DESKTOP);
  const far = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let top = 0; top <= far; top += 300) {
    await page.evaluate((y) => {
      scrollTo({ top: y, behavior: 'instant' });
    }, top);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const wrong: string[] = [];
          for (const ground of document.querySelectorAll('.ground')) {
            const pip = ground.querySelector('.traveler > svg');
            if (pip === null) continue;
            const { top, bottom } = ground.getBoundingClientRect();
            const away = Math.max(top - innerHeight, -bottom) / innerHeight;
            const drawn = pip.checkVisibility();
            const name = ground.getAttribute('aria-labelledby') ?? '';
            if (away <= 0.2 && !drawn) wrong.push(`${name} has none`);
            if (away >= 0.3 && drawn) wrong.push(`${name} still has one`);
          }
          return wrong;
        }),
      )
      .toEqual([]);
  }
});

for (const [size, longest] of [
  [PHONE, 0.6],
  [DESKTOP, 1.15],
] as const) {
  test(`the story stops on the screen for a short while at ${String(size.width)}px`, async ({
    page,
  }) => {
    await open(page, size);
    const phone = size === PHONE;
    const stage = page.locator('.stage');
    const pin = await page.evaluate(
      () =>
        ((document.querySelector<HTMLElement>('.story')?.offsetHeight ?? 0) -
          (document.querySelector<HTMLElement>('.stage')?.offsetHeight ?? 0)) /
        innerHeight,
    );
    expect(pin).toBeGreaterThan(0.3);
    expect(pin).toBeLessThanOrEqual(longest);

    // The first thing that is on the screen, and it is all there.
    await toStory(page, 0);
    expect(await steps(page)).toEqual({
      pips: [1, 0, 0],
      words: phone ? [1, 0, 0] : [1, 1, 1],
      photos: [1, 0],
    });
    const top = (await stage.boundingBox())?.y ?? NaN;
    // Some browsers scroll by whole pixels only.
    const moved = async () => Math.abs(((await stage.boundingBox())?.y ?? NaN) - top);
    await expect(stage).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator('.story').getByText(/^7.2.MB$/)).toBeInViewport();

    await toStory(page, 0.6);
    expect(await steps(page)).toMatchObject({
      pips: [0, 1, 0],
      words: phone ? [0, 1, 0] : [1, 1, 1],
      photos: [0, 0],
    });
    expect(await moved()).toBeLessThanOrEqual(1);
    // The first color has reached all of him, and the other two are on their way.
    const [first = NaN, second = NaN, third = NaN] = await page
      .locator('.wash')
      .evaluateAll((all) =>
        all.map((one) => parseFloat(getComputedStyle(one).translate.split(' ')[1] ?? '0')),
      );
    expect(first).toBeCloseTo(0, 1);
    expect(second).toBeGreaterThan(10);
    expect(third).toBeGreaterThan(second + 10);

    await toStory(page, 1);
    expect(await steps(page)).toEqual({
      pips: [0, 0, 1],
      words: phone ? [0, 0, 1] : [1, 1, 1],
      photos: [0, 1],
    });
    expect(await moved()).toBeLessThanOrEqual(1);
    await expect(page.locator('.story').getByText(/^631.KB$/)).toBeInViewport();
  });
}

test('at every size, the story shows its heading whole or not at all, and no words on a drawing', async ({
  page,
}) => {
  test.slow();
  await open(page, PHONE);
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [430, 800],
    [640, 900],
    [768, 1024],
    [900, 700],
    [1024, 768],
    [1280, 720],
    [1366, 650],
    [1440, 789],
    [1920, 1000],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const share of [0, 0.22, 0.6, 1]) {
      await toStory(page, share);
      const at = `${String(width)} × ${String(height)} at ${String(share)}`;
      expect(await wordsOnDrawings(page), at).toEqual([]);
      const { heading, end } = await page.evaluate(() => {
        const boxes = (which: string) =>
          [...document.querySelectorAll(which)].map((one) => one.getBoundingClientRect());
        const head = boxes('.stage .ground-head > *');
        return {
          heading: head.every(({ top }) => top > -4) || head.every(({ bottom }) => bottom < 4),
          end: Math.max(...boxes('.story-text > *').map(({ bottom }) => bottom)),
        };
      });
      expect(heading, at).toBe(true);
      expect(end, at).toBeLessThanOrEqual(height);
    }
  }
});

test('the wheel scrolls through the story as far as anywhere else', async ({ page }) => {
  await open(page, DESKTOP);
  await toStory(page, 0.3);
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(Math.round(before) + 300);
});

test('with reduced motion, the whole story is there at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(PHONE);
  await page.goto('/');
  const grounds = page.locator('.grounds');
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeAttached();
  const all = { pips: [1, 1, 1], words: [1, 1, 1], photos: [1, 1] };
  expect(await steps(page)).toEqual(all);
  await expect(grounds.locator('.way').first()).toBeHidden();
  await expect(grounds).not.toHaveAttribute('data-motion');

  // It can be changed at any time.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(grounds).toHaveAttribute('data-motion');
  await toStory(page, 0);
  expect((await steps(page)).pips).toEqual([1, 0, 0]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(grounds).not.toHaveAttribute('data-motion');
  expect(await steps(page)).toEqual(all);
});

test('on paper, everything is there and Pip isn’t on every page', async ({ page }) => {
  await open(page, { width: 794, height: 1123 });
  await page.emulateMedia({ media: 'print' });
  expect(await steps(page)).toEqual({ pips: [1, 1, 1], words: [1, 1, 1], photos: [1, 1] });
  await expect(page.locator('.way').first()).toBeHidden();
  for (const pip of await page.locator('.seat > .perched').all()) {
    await expect(pip).toHaveCSS('opacity', '1');
  }
});

for (const size of [PHONE, DESKTOP]) {
  test(`without scroll-driven animations, it plays step by step at ${String(size.width)}px`, async ({
    page,
  }) => {
    await withoutTimelines(page);
    await open(page, size);
    await expect(page.locator('.grounds')).toHaveAttribute('data-motion', 'steps');
    const pips = async () => (await steps(page)).pips;
    await toStory(page, 0);
    expect(await pips()).toEqual([1, 0, 0]);
    await toStory(page, 0.5);
    await expect.poll(pips).toEqual([0, 1, 0]);
    await toStory(page, 0.95);
    await expect.poll(pips).toEqual([0, 0, 1]);
    await expect.poll(async () => (await steps(page)).photos).toEqual([0, 1]);
    await toStory(page, 0);
    await expect.poll(pips).toEqual([1, 0, 0]);

    // On the branch while there is no other place for him, and then on the next side branch.
    const climbing = page.locator('[data-ground="png"] > .way > .traveler');
    const seat = page.locator('[data-ground="avif"] .seat');
    await page.locator('.tool-rows').evaluate((rows) => {
      rows.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await expect(climbing).toHaveCSS('opacity', '1');
    await expect(seat.locator('.perched')).toHaveCSS('opacity', '0');
    await seat.evaluate((one) => {
      scrollBy({
        top: one.getBoundingClientRect().bottom - innerHeight * 0.4,
        behavior: 'instant',
      });
    });
    await expect(seat.locator('.perched')).toHaveCSS('opacity', '1');
    await expect(climbing).toHaveCSS('opacity', '0');
  });
}

test('on the branch, Pip is in one piece in every color', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The drawing is the same in every browser');
  for (const theme of ['light', 'dark'] as const) {
    await chooseTheme(page, theme);
    // Wide enough that the edge of the window doesn't cut him.
    await open(page, { width: 1920, height: 1000 });
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '.grounds * { visibility: hidden } .traveler, .traveler * { visibility: visible }' +
          '.traveler { opacity: 1 !important; animation: none !important }',
      );
      document.adoptedStyleSheets = [sheet];
    });
    const ways = page.locator('.ground > .way');
    await expect(ways).toHaveCount(5);
    for (const way of await ways.all()) {
      await way.evaluate((one) => {
        const { top, height } = one.getBoundingClientRect();
        scrollBy({ top: top + height / 2 - innerHeight * 0.42, behavior: 'instant' });
      });
      expect(await pieces(way.locator('.traveler > svg').last()), theme).toBe(1);
    }
  }
});

test('scrolling through the whole page stays smooth on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  test.slow();
  await open(page, DESKTOP);
  // Saving megabytes for offline use at the same time would be measured too.
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const rounds = await page.evaluate(async () => {
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    const all: number[][] = [];
    for (let round = 0; round < 3; round++) {
      const lengths: number[] = [];
      all.push(lengths);
      const far = document.documentElement.scrollHeight - innerHeight;
      const start = await frame();
      let last = start;
      while (last - start < 3000) {
        scrollTo({ top: (far * (last - start)) / 3000, behavior: 'instant' });
        const now = await frame();
        lengths.push(now - last);
        last = now;
      }
    }
    return all;
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const p95 = rounds.map(
    (frames) => [...frames].sort((a, b) => a - b)[Math.floor((frames.length - 1) * 0.95)] ?? 0,
  );
  const report = `6x CPU, scrolling: p95 ${p95.map((ms) => ms.toFixed(1)).join(', ')}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  // Whatever else the computer is doing can only make frames longer, so the best round counts.
  expect(Math.min(...p95)).toBeLessThan(51);
});
