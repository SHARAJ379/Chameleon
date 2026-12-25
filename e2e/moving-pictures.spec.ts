import type { Locator, Page } from '@playwright/test';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';
import { differentParts } from './pixels.ts';

/*
 * The small pictures on the big tiles and beside the exam presets, which play once on their way up
 * the screen. home.spec.ts checks the same page with reduced motion, where they are complete.
 */

const SIZES = [
  { width: 360, height: 740 },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
];

async function open(page: Page, size = { width: 1440, height: 900 }) {
  await page.setViewportSize(size);
  await page.goto('/');
  await expect(page.locator('.tiles[data-moves]')).toBeAttached();
  await expect(page.locator('.exam-example[data-moves]')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

/** Every picture, by the tile that it is on. */
const pictures = (page: Page) =>
  [
    ...['convert', 'compress', 'merge', 'sign', 'metadata'].map((tile) => ({
      name: tile,
      picture: page.locator(`[data-tile='${tile}'] .moving-picture`),
    })),
    { name: 'crop', picture: page.locator('.exam-crop') },
    { name: 'checks', picture: page.locator('.exam-checks') },
  ] as const;

/** Scrolls to where a share of the picture has played. */
async function toShare(picture: Locator, share: number) {
  await picture.evaluate(async (one, share) => {
    const { top, height } = one.getBoundingClientRect();
    const covered = (0.28 + 0.24 * share) * (innerHeight + height);
    scrollBy({ top: top - innerHeight + covered, behavior: 'instant' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, share);
}

// Tall enough for all of every picture to be on the screen until it has played. The browser would
// scroll to one that isn't before it takes a picture of it, and it moves with the scrolling.
for (const { width, height } of [
  { width: 360, height: 780 },
  { width: 820, height: 1180 },
  { width: 1440, height: 1400 },
]) {
  test(`each picture plays, and ends as it looks without motion, at ${String(width)}px`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', 'WebKit logs an error for every picture that a test takes');
    test.slow();
    await open(page, { width, height });
    // Pip sits so close to the photo that his crest is in its corner, and he isn't what this is about.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('.perched, .traveler { visibility: hidden !important }');
      document.adoptedStyleSheets = [sheet];
    });
    for (const { name, picture } of pictures(page)) {
      const shots: Buffer[] = [];
      // The checks lie on a corner of the photo, and are done later.
      for (const share of [0.1, 0.5, name === 'crop' ? 1.8 : 1.1]) {
        await toShare(picture, share);
        await expect(picture).toBeInViewport({ ratio: 1 });
        shots.push(await picture.screenshot());
      }
      const [first, middle, last] = shots as [Buffer, Buffer, Buffer];
      expect(await differentParts(page, first, middle), `${name}, first half`).toBeGreaterThan(0);
      expect(await differentParts(page, middle, last), `${name}, second half`).toBeGreaterThan(0);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('[data-moves]')).toHaveCount(0);
      const still = await picture.screenshot();
      expect(await differentParts(page, still, last), `${name}, at the end`).toBe(0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(page.locator('[data-moves]')).toHaveCount(2);
    }
  });
}

for (const size of SIZES) {
  test(`no picture touches the words beside it while it plays at ${String(size.width)}px`, async ({
    page,
  }) => {
    await open(page, size);
    for (const { name, picture } of pictures(page).slice(0, 5)) {
      for (const share of [0, 0.25, 0.5, 0.75, 1]) {
        await toShare(picture, share);
        const touching = await picture.evaluate((one) => {
          const words = one.parentElement?.querySelector('.tile-text');
          if (words == null) throw new Error('no words');
          const range = document.createRange();
          range.selectNodeContents(words);
          const lines = [...range.getClientRects()];
          // Each part shows only what is inside its own edges.
          return [...one.querySelectorAll('svg svg *, svg *')].flatMap((shape) => {
            const part = [...one.querySelectorAll('.moving-picture > svg, .band')].find((each) =>
              each.contains(shape),
            );
            if (part === undefined || !shape.checkVisibility({ opacityProperty: true })) return [];
            const [a, b] = [shape.getBoundingClientRect(), part.getBoundingClientRect()];
            const [left, right] = [Math.max(a.left, b.left), Math.min(a.right, b.right)];
            const [top, bottom] = [Math.max(a.top, b.top), Math.min(a.bottom, b.bottom)];
            const hit = lines.some(
              (line) =>
                left < line.right && right > line.left && top < line.bottom && bottom > line.top,
            );
            return hit ? [`${part.getAttribute('class') ?? ''} ${shape.tagName}`] : [];
          });
        });
        expect(touching, `${name} at ${String(share)}`).toEqual([]);
      }
    }
  });
}

test('the pen is always at the end of the line that it draws', async ({ page }) => {
  await open(page);
  const picture = page.locator("[data-tile='sign'] .moving-picture");
  for (const share of [0.1, 0.3, 0.45, 0.7, 0.85, 1]) {
    await toShare(picture, share);
    const apart = await picture.evaluate((one) => {
      const pen = one.querySelector<SVGGElement>('.pen')?.getScreenCTM();
      if (pen == null) throw new Error('no pen');
      const ends = [...one.querySelectorAll<SVGPathElement>('.drawn')].flatMap((line) => {
        const drawn = 1 - parseFloat(getComputedStyle(line).strokeDashoffset);
        const matrix = line.getScreenCTM();
        if (drawn <= 0.01 || matrix === null) return [];
        const end = line.getPointAtLength(line.getTotalLength() * Math.min(1, drawn));
        return [end.matrixTransform(matrix)];
      });
      const end = ends.at(-1);
      return end === undefined ? NaN : Math.hypot(end.x - pen.e, end.y - pen.f) / pen.a;
    });
    expect(apart, String(share)).toBeLessThan(6);
  }
});

test('the exam rules can be read at any time', async ({ page }) => {
  await open(page, SIZES[0]);
  const checks = page.locator('.exam-checks');
  for (const share of [0, 0.5, 1]) {
    await toShare(checks, share);
    for (const text of ['Format: Pass.', 'Dimensions: Pass.', 'File size: Pass.', 'Color: Pass.']) {
      await expect(checks.getByText(text)).toBeInViewport({ ratio: 1 });
    }
  }
});

test('where a browser can’t follow the scrolling, each picture plays once it is reached', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (condition: string) => !condition.includes('timeline') && supports(condition);
  });
  await open(page);
  await expect(page.locator('.tiles')).toHaveAttribute('data-moves', 'time');
  const states = (picture: Locator) =>
    picture.evaluate((one) => [
      ...new Set(one.getAnimations({ subtree: true }).map(({ playState }) => playState)),
    ]);
  const [convert, , , sign] = pictures(page).map(({ picture }) => picture);
  if (convert === undefined || sign === undefined) throw new Error('no pictures');
  expect(await states(convert)).toEqual(['paused']);
  await toShare(convert, 0.6);
  await expect(convert).toHaveAttribute('data-reached', '');
  await expect.poll(() => states(convert)).toEqual(['finished']);
  expect(await states(sign)).toEqual(['paused']);
  // Someone who jumps past a picture and comes back finds it complete.
  await page.evaluate(() => {
    scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  });
  await expect.poll(() => states(sign)).toEqual(['finished']);
});

test('with reduced motion and on paper, every picture is complete', async ({ page }) => {
  await open(page);
  const animations = () =>
    page.evaluate(
      () =>
        document
          .getAnimations()
          .filter(
            ({ effect }) =>
              effect instanceof KeyframeEffect &&
              effect.target?.closest('.moving-picture') !== null,
          ).length,
    );
  expect(await animations()).toBeGreaterThan(10);
  await page.emulateMedia({ media: 'print' });
  expect(await animations()).toBe(0);
  await page.emulateMedia({ media: 'screen', reducedMotion: 'reduce' });
  await expect(page.locator('[data-moves]')).toHaveCount(0);
  expect(await animations()).toBe(0);
});

test('scrolling past the pictures stays smooth on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  test.slow();
  await open(page);
  // Saving megabytes for offline use at the same time would be measured too.
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const rounds = await page.evaluate(async () => {
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    const place = (selector: string) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return (box?.top ?? NaN) + scrollY;
    };
    const [from, to] = [place('.tiles') - innerHeight, place('.exam-checks')];
    const all: number[][] = [];
    for (let round = 0; round < 3; round++) {
      const lengths: number[] = [];
      all.push(lengths);
      const start = await frame();
      let last = start;
      while (last - start < 3000) {
        scrollTo({ top: from + ((to - from) * (last - start)) / 3000, behavior: 'instant' });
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
  const report = `6x CPU, pictures: p95 ${p95.map((ms) => ms.toFixed(1)).join(', ')}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  // Whatever else the computer is doing can only make frames longer, so the best round counts.
  expect(Math.min(...p95)).toBeLessThan(51);
});
