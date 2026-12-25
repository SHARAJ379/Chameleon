import type { Page } from '@playwright/test';
import { expect, formatButton, test, waitUntilSavedOffline } from './fixtures.ts';

const SCENE = 'src/engine/fixtures/scene.png';

const tree = (page: Page) => page.locator('.file-tree');
const files = (page: Page) => page.locator('.file-tree .file:visible');
const taken = (page: Page) => page.locator('.pip-stage .taken-file');
const cloud = (page: Page) => page.locator('.pip-cloud');
const rings = (page: Page) => page.locator('.drop-panel .scales > i');

/** Room for all five cards, and for the drop box below them. */
const LAPTOP = { width: 1440, height: 900 };

/** An empty part of the drop box, away from its rounded corners. */
async function clickScales(page: Page): Promise<void> {
  const panel = page.locator('.drop-panel');
  const box = await panel.boundingBox();
  if (box === null) throw new Error('no drop box');
  await panel.click({ position: { x: box.width * 0.55, y: box.height * 0.4 } });
}

/** Pip waits 8 to 10 seconds between two cards. These tests don't, but note what was asked for. */
async function hurry(page: Page, soon: number): Promise<void> {
  await page.addInitScript((wait) => {
    const real = window.setTimeout.bind(window);
    const asked: number[] = [];
    Object.assign(window, { asked });
    window.setTimeout = ((run: TimerHandler, ms?: number, ...rest: unknown[]) => {
      if (ms === undefined || ms < 8000 || ms > 10_000) return real(run, ms, ...rest);
      asked.push(ms);
      return real(run, wait, ...rest);
    }) as typeof window.setTimeout;
  }, soon);
}

/** How near the tree comes to any word or control, and to any part of Pip, in pixels. */
const nearest = (page: Page) =>
  page.evaluate(() => {
    type Box = readonly [name: string, left: number, top: number, right: number, bottom: number];
    const boxOf = (name: string, box: DOMRect): Box => [
      name,
      box.left,
      box.top,
      box.right,
      box.bottom,
    ];
    const things: Box[] = [];
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node !== null; node = words.nextNode()) {
      const element = node.parentElement;
      if (node.textContent?.trim() === '' || element === null) continue;
      if (element.closest('.file-tree, .sr-only, title') !== null) continue;
      if (element.getBoundingClientRect().width < 3 || !element.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        // A line's box is taller than its letters.
        const size = parseFloat(getComputedStyle(element).fontSize);
        const middle = (box.top + box.bottom) / 2;
        if (box.width > 1) {
          things.push([
            node.textContent ?? '',
            box.left,
            middle - size * 0.42,
            box.right,
            middle + size * 0.42,
          ]);
        }
      }
    }
    for (const control of document.querySelectorAll('header a, button, .format-chip')) {
      if (control.checkVisibility()) {
        things.push(boxOf(control.textContent, control.getBoundingClientRect()));
      }
    }
    // Pip's eyes and crest, which are what reaches toward the branch.
    const stage = document.querySelector('.pip-stage')?.getBoundingClientRect();
    if (stage !== undefined) {
      const unit = stage.width / 480;
      for (const [x, y, r] of [
        [122, 112, 48],
        [288, 112, 48],
        [205, 70, 34],
      ] as const) {
        things.push([
          'Pip',
          stage.left + (x - r) * unit,
          stage.top + (y - r) * unit,
          stage.left + (x + r) * unit,
          stage.top + (y + r) * unit,
        ]);
      }
    }
    const parts: Box[] = [];
    for (const part of document.querySelectorAll('.file-tree :is(.file, .stem, .leaf)')) {
      if (part.checkVisibility()) parts.push(boxOf(part.className, part.getBoundingClientRect()));
    }
    for (const wood of document.querySelectorAll<SVGPathElement>('.file-tree .wood .bark')) {
      const group = wood.parentElement;
      const matrix = wood.getScreenCTM();
      if (group === null || matrix === null || getComputedStyle(group).display === 'none') continue;
      const half = parseFloat(getComputedStyle(wood).strokeWidth) / 2;
      for (let along = 0; along <= wood.getTotalLength(); along += 6) {
        const point = wood.getPointAtLength(along).matrixTransform(matrix);
        parts.push(['wood', point.x - half, point.y - half, point.x + half, point.y + half]);
      }
    }
    let least = { distance: Number.POSITIVE_INFINITY, what: '' };
    let pip = Number.POSITIVE_INFINITY;
    for (const [part, left, top, right, bottom] of parts) {
      for (const [thing, l, t, r, b] of things) {
        const distance = Math.hypot(
          Math.max(l - right, left - r, 0),
          Math.max(t - bottom, top - b, 0),
        );
        if (thing === 'Pip') pip = Math.min(pip, distance);
        else if (distance < least.distance)
          least = { distance, what: `${part} and ${thing.trim()}` };
      }
    }
    return { ...least, pip, parts: parts.length };
  });

for (const width of [320, 350, 414, 640, 768, 1024, 1100, 1199, 1200, 1360, 1440, 1920]) {
  test(`the tree keeps clear of words, buttons and Pip at ${String(width)}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('pip').locator('> svg')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const { distance, what, pip, parts } = await nearest(page);
    expect(parts).toBeGreaterThan(20);
    // Room to spare, since letters are not quite as wide on every computer.
    expect(distance, what).toBeGreaterThanOrEqual(16);
    expect(pip).toBeGreaterThan(3);

    // It takes no room and no taps, and never makes the page scroll sideways.
    const panel = () => page.locator('.drop-panel').boundingBox();
    const before = await panel();
    for (const card of await files(page).all()) {
      const box = await card.boundingBox();
      if (box === null) continue;
      const hit = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('.file-tree') === null,
        [box.x + box.width / 2, box.y + box.height / 2] as const,
      );
      expect(hit).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await tree(page).evaluate((element: HTMLElement) => {
      element.style.display = 'none';
    });
    expect(await panel()).toEqual(before);
  });
}

test('fewer cards as the room gets smaller, and none where they would be too small', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const shown = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    return files(page).count();
  };
  await expect.poll(() => shown(1440)).toBe(5);
  expect(await shown(1200)).toBe(4);
  // Between 1024 and 1199 there is room for the bough and two files, and no twig.
  expect(await shown(1199)).toBe(2);
  expect(await shown(1024)).toBe(2);
  expect(await shown(768)).toBe(4);
  expect(await shown(640)).toBe(3);
  expect(await shown(414)).toBe(2);
  // A phone of 360px keeps the branch and its leaves only.
  expect(await shown(360)).toBe(0);
  await expect(page.locator('.file-tree .wood-phone .bark')).toBeVisible();
  await expect(page.locator('.file-tree .leaf:visible')).toHaveCount(3);
  expect(await shown(320)).toBe(2);
});

test('the cloud comes first, then Pip eats a picture, and a new card drops in the chosen color', async ({
  page,
}) => {
  test.setTimeout(45_000);
  await hurry(page, 1500);
  await page.setViewportSize(LAPTOP);
  await page.goto('/');
  // Chosen without scrolling, which would take the branch off the screen.
  await formatButton(page, 'JPG').click();
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  await expect(cloud(page)).toHaveAttribute('data-state', 'drifting');
  expect(await taken(page).count()).toBe(0);
  await expect(cloud(page)).toHaveAttribute('data-state', 'gone', { timeout: 10_000 });

  await expect(taken(page)).toBeAttached({ timeout: 15_000 });
  const eaten = page.locator('.hanging[data-state]');
  await expect(eaten).toHaveCount(1);
  // PDFs only sway: this tool converts pictures.
  await expect(eaten).not.toHaveClass(/hanging-pdf/);
  await expect(taken(page)).toHaveCount(0);

  // The one that drops in wears the format's color and name.
  await expect(page.locator('.hanging .file b[data-label="JPG"]')).toHaveCount(2, {
    timeout: 5000,
  });
  await expect(eaten).toHaveCount(0, { timeout: 5000 });

  const asked = await page.evaluate(() => (window as unknown as { asked: number[] }).asked);
  expect(asked.length).toBeGreaterThan(0);
  for (const wait of asked) {
    expect(wait).toBeGreaterThanOrEqual(8000);
    expect(wait).toBeLessThanOrEqual(10_000);
  }
});

test('a new format goes through the cards, and they keep their own colors', async ({ page }) => {
  await page.goto('/');
  await expect(tree(page)).toBeAttached();
  await page.evaluate(() => {
    const root = document.querySelector('.file-tree');
    if (root === null) return;
    const worn: string[] = [];
    Object.assign(window, { worn });
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const file = target as HTMLElement;
        if (file.dataset['skin'] !== 'png') continue;
        worn.push(file.querySelector('b')?.dataset['label'] ?? '');
      }
    }).observe(root, {
      subtree: true,
      attributeFilter: ['data-skin'],
    });
  });
  await formatButton(page, 'PNG').click();
  const skins = () =>
    page
      .locator('.file-tree .file')
      .evaluateAll((all) => all.map((file) => (file as HTMLElement).dataset['skin']));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { worn: string[] }).worn.length))
    .toBeGreaterThanOrEqual(3);
  await expect.poll(skins).toEqual(['jpg', 'png', 'pale', 'paper', 'webp']);
  expect(await page.evaluate(() => (window as unknown as { worn: string[] }).worn)).not.toContain(
    'PDF',
  );
});

test('a real file comes first, and the tree is quiet once files are added', async ({ page }) => {
  test.setTimeout(45_000);
  await hurry(page, 1200);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await expect(taken(page)).toBeAttached({ timeout: 20_000 });

  await page.getByTestId('file-input').setInputFiles(SCENE);
  await expect(taken(page)).toHaveCount(0);
  await expect(tree(page)).toHaveAttribute('data-still', '');
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('.file-tree .hanging')].flatMap((card) =>
          card.getAnimations().map((animation) => animation.playState),
        ),
      ),
    )
    .not.toContain('running');
  // Several of Pip's turns go by, and he takes nothing.
  await page.waitForTimeout(3500);
  expect(await taken(page).count()).toBe(0);
});

test('the tree stops while a file is held, and goes on when it is taken away', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  const hold = (kind: 'dragover' | 'dragleave') =>
    page.evaluate((type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'holiday.jpg', { type: 'image/jpeg' }));
      document.body.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
      );
    }, kind);
  await hold('dragover');
  await expect(tree(page)).toHaveAttribute('data-still', '');
  await hold('dragleave');
  await expect(tree(page)).not.toHaveAttribute('data-still', '');
});

test('off the screen the tree stands still', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await expect(tree(page)).not.toHaveAttribute('data-still', '');
  await page.evaluate(() => {
    scrollTo(0, document.body.scrollHeight);
  });
  await expect(tree(page)).toHaveAttribute('data-still', '');
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  await expect(tree(page)).not.toHaveAttribute('data-still', '');
});

test('a click in the drop box sends a ring through the scales, and it goes away', async ({
  page,
}) => {
  await page.goto('/');
  await clickScales(page);
  // One as the mouse arrives, and one for the click.
  await expect(rings(page).first()).toBeAttached();
  await expect(rings(page)).toHaveCount(0, { timeout: 5000 });
});

test('with reduced motion the tree is complete and still', async ({ page }) => {
  await hurry(page, 500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(LAPTOP);
  await page.goto('/');
  await expect(files(page)).toHaveCount(5);
  await clickScales(page);
  await page.waitForTimeout(2000);
  expect(await taken(page).count()).toBe(0);
  await expect(rings(page)).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((animation) => (animation.effect as KeyframeEffect).target?.closest('.file-tree'))
          .length,
    ),
  ).toBe(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 414, height: 860 }, hasTouch: true });

  test('Pip reaches a card past the headline, and a tap sends a ring', async ({ page }) => {
    test.setTimeout(45_000);
    await hurry(page, 1200);
    await page.goto('/');
    await expect(taken(page)).toBeAttached({ timeout: 20_000 });
    await page.locator('.drop-panel').tap({ position: { x: 200, y: 40 } });
    await expect(rings(page)).toHaveCount(1);
  });
});

test('the hero stays smooth on a CPU slowed six times', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  test.setTimeout(90_000);
  await hurry(page, 3600);
  // Saved for offline use beforehand, so that only the page itself is measured.
  await page.goto('/');
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const p95: number[][] = [];
  for (let round = 0; round < 2; round++) {
    await page.reload();
    await expect(cloud(page)).toHaveAttribute('data-state', 'gone', { timeout: 20_000 });
    // Swaying, then a snack, then a new format's color with a ring in the scales.
    const lengths = await page.evaluate(async () => {
      const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
      const measure = async (ready: () => boolean, duration: number) => {
        while (!ready()) await frame();
        const gaps: number[] = [];
        let last = await frame();
        const end = last + duration;
        while (last < end) {
          const now = await frame();
          gaps.push(now - last);
          last = now;
        }
        gaps.sort((a, b) => a - b);
        return gaps[Math.floor((gaps.length - 1) * 0.95)] ?? 0;
      };
      const sway = await measure(() => true, 1500);
      const snack = await measure(() => document.querySelector('.taken-file') !== null, 1500);
      const panel = document.querySelector<HTMLElement>('.drop-panel');
      const box = panel?.getBoundingClientRect();
      panel?.querySelector<HTMLInputElement>('input[type=radio]:not(:checked)')?.click();
      panel?.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: (box?.left ?? 0) + (box?.width ?? 0) * 0.6,
          clientY: (box?.top ?? 0) + (box?.height ?? 0) * 0.4,
        }),
      );
      const color = await measure(() => true, 1100);
      return [sway, snack, color];
    });
    p95.push(lengths);
  }
  const report = `6x CPU, hero: p95 sway/snack/color ${p95
    .map((round) => round.map((ms) => ms.toFixed(1)).join('/'))
    .join(', ')}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  for (const part of [0, 1]) {
    expect(Math.min(...p95.map((round) => round[part] ?? 0))).toBeLessThan(51);
  }
});
