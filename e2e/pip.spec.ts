import type { Page } from '@playwright/test';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';

const SCENE = 'src/engine/fixtures/scene.png';
const panel = (page: Page) => page.locator('.drop-panel');
const drawing = (page: Page) => page.getByTestId('pip').locator('> svg');
const small = (page: Page) => page.getByTestId('pip-result').locator('svg');

/** Holds or drops a JPG somewhere on the page. */
async function drag(page: Page, type: 'dragover' | 'drop', x: number, y: number): Promise<void> {
  await page.evaluate(
    ([kind, clientX, clientY]) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'holiday.jpg', { type: 'image/jpeg' }));
      const target = document.elementFromPoint(clientX, clientY) ?? document.body;
      target.dispatchEvent(
        new DragEvent(kind, { bubbles: true, cancelable: true, clientX, clientY, dataTransfer }),
      );
    },
    [type, x, y] as const,
  );
}

/** Notes whether the tongue is ever shown. It is gone again in half a second. */
async function watchForTongue(page: Page): Promise<() => Promise<boolean>> {
  // A test can pick a file before Pip is there to catch it. The rest of the page comes after him.
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await page.evaluate(() => {
    new MutationObserver((changes) => {
      const added = changes.flatMap((change) => [...change.addedNodes]);
      if (added.some((node) => (node as Element).className === 'pip-overlay')) {
        document.body.dataset['tongue'] = 'shown';
      }
    }).observe(document.body, { childList: true });
  });
  return () => page.evaluate(() => document.body.dataset['tongue'] === 'shown');
}

/** Text and controls that any drawn part of Pip is on top of. */
const covered = (page: Page) =>
  page.evaluate(() => {
    const parts = [...document.querySelectorAll('.pip-stage svg :is(path, circle, rect)')]
      .filter((part) => part.closest('clipPath') === null)
      .map((part) => {
        const box = part.getBoundingClientRect();
        // Below the edge that Pip holds, only the fingers can be seen.
        const stage = part.closest('.pip-stage')?.getBoundingClientRect();
        const { left, right, top } = box;
        return { left, right, top, bottom: Math.min(box.bottom, stage?.bottom ?? 0) };
      });
    const things: [string, DOMRect][] = [];
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node !== null; node = words.nextNode()) {
      if (node.textContent?.trim() === '') continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) things.push([node.textContent ?? '', box]);
    }
    for (const control of document.querySelectorAll('a, button, input, select, .format-chip')) {
      things.push([control.outerHTML.slice(0, 80), control.getBoundingClientRect()]);
    }
    return things
      .filter(([, box]) =>
        parts.some(
          (part) =>
            box.width > 1 &&
            box.left < part.right &&
            box.right > part.left &&
            box.top < part.bottom &&
            box.bottom > part.top,
        ),
      )
      .map(([name]) => name);
  });

for (const width of [360, 390, 768, 1024, 1440]) {
  test(`Pip holds the panel's edge and covers nothing at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const box = await page.locator('.drop-panel').boundingBox();
    const pip = await page.getByTestId('pip').boundingBox();
    if (box === null || pip === null) throw new Error('Pip or the panel is missing');
    // The drawing's edge line is on the panel's real edge.
    expect(Math.abs(pip.y + (pip.width * 400) / 480 - box.y)).toBeLessThan(1);
    expect(await covered(page)).toEqual([]);
    // As far as Pip ever leans while watching: towards the far corner of the panel, and up.
    for (const [x, y] of [
      [box.x + 4, box.y + 200],
      [width - 4, 4],
    ] as const) {
      await drag(page, 'dragover', x, y);
      await expect(drawing(page)).toHaveAttribute('data-busy');
      expect(await covered(page)).toEqual([]);
    }

    // The small one holds the first file's edge, and covers nothing with its hands in the air.
    await page.getByTestId('file-input').setInputFiles([SCENE, 'src/engine/fixtures/cutout.png']);
    await page.getByRole('button', { name: /^Convert 2 files/ }).click();
    await expect(small(page)).toHaveAttribute('data-mood', 'success');
    await expect(page.getByRole('button', { name: 'Download all as ZIP' })).toBeVisible();
    await expect(small(page)).toBeInViewport({ ratio: 0.9 });
    expect(await covered(page)).toEqual([]);
    const card = await page.getByRole('listitem').filter({ hasText: 'scene.webp' }).boundingBox();
    const held = await page.getByTestId('pip-result').boundingBox();
    if (card === null || held === null) throw new Error('Pip or the file is missing');
    expect(Math.abs(held.y + (held.width * 400) / 480 - card.y)).toBeLessThan(1);
  });
}

test('both eyes follow a file, and the tongue fetches it from where it was dropped', async ({
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect(drawing(page)).toBeVisible();
  await page.clock.pauseAt(60_000);
  const box = await page.locator('.drop-panel').boundingBox();
  if (box === null) throw new Error('no panel');
  const at = { x: Math.round(box.x + 90), y: Math.round(box.y + 60) };

  const pupil = (side: string) =>
    page.locator(`[data-testid="pip"] [data-part="${side}Pupil"]`).getAttribute('transform');
  await drag(page, 'dragover', at.x, at.y);
  await page.clock.runFor(100);
  expect(await pupil('left')).not.toBe(await pupil('right'));
  // Pip and the panel wear the file's color for now. What it will be converted to is the same.
  await expect(panel(page)).toHaveAttribute('data-skin', 'jpg');
  await expect(page.getByTestId('pip')).toHaveAttribute('data-skin', 'jpg');
  await expect(page.getByText('Let go. It’s hungry.')).toBeVisible();
  const format = await page.locator('input[name="format"]:checked').evaluate((input) => {
    return input.parentElement?.textContent.toLowerCase();
  });
  expect(format).toBe('webp');

  await drag(page, 'drop', at.x, at.y);
  // Time stands still here, so the file was added without waiting for Pip.
  await expect(page.getByRole('listitem').filter({ hasText: 'holiday.jpg' })).toBeVisible();
  const file = await page.locator('.pip-file').boundingBox();
  if (file === null) throw new Error('no file');
  expect(Math.abs(file.x + file.width / 2 - at.x)).toBeLessThan(2);
  expect(Math.abs(file.y + file.height / 2 - at.y)).toBeLessThan(2);

  await page.clock.runFor(260);
  const tip = await page.locator('.pip-tongue > span').boundingBox();
  if (tip === null) throw new Error('no tongue');
  // The page is on its way to the added file by now, and the place of the drop moves with it.
  const dropped = at.y - (await page.evaluate(() => scrollY));
  expect(Math.hypot(tip.x + tip.width / 2 - at.x, tip.y + tip.height / 2 - dropped)).toBeLessThan(
    12,
  );

  await page.clock.runFor(400);
  await expect(page.locator('.pip-overlay')).toHaveCount(0);
  await expect(panel(page)).not.toHaveAttribute('data-skin');
  await expect(page.getByTestId('pip')).not.toHaveAttribute('data-skin');
  await page.clock.runFor(300);
  await expect(drawing(page)).not.toHaveAttribute('data-busy');
});

/** Where each eye of the big Pip looks, from its resting place. */
const gaze = (page: Page) =>
  page.evaluate(() =>
    ['leftPupil', 'rightPupil'].map((part) => {
      const pupil = document.querySelector(`[data-testid="pip"] [data-part="${part}"]`);
      const moved = /translate\((\S+) (\S+)\)/.exec(pupil?.getAttribute('transform') ?? '');
      return { x: Number(moved?.[1] ?? 0), y: Number(moved?.[2] ?? 0) };
    }),
  );
type Gaze = Awaited<ReturnType<typeof gaze>>;
/** The same place, give or take the breath that Pip's own size changes by. */
function expectSameGaze(now: Gaze, before: Gaze): void {
  for (const [i, { x, y }] of now.entries()) {
    expect(Math.hypot(x - (before[i]?.x ?? 0), y - (before[i]?.y ?? 0))).toBeLessThan(0.5);
  }
}
const AT_REST = [
  { x: 0, y: 0 },
  { x: 0, y: 0 },
];

/** Opens the page with a clock that only the test moves on. */
async function openStill(page: Page): Promise<void> {
  // Pip's own glances come at random moments. This puts the first one twenty minutes away.
  await page.addInitScript(() => {
    Math.random = () => 500.25;
  });
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect(drawing(page)).toBeVisible();
  await page.clock.pauseAt(60_000);
  // The cloud comes and goes first. With reduced motion there is none.
  await page.clock.runFor(4000);
  await expect(page.locator('.pip-cloud')).toBeHidden();
  expect(await gaze(page)).toEqual(AT_REST);
}

test('the eyes follow the pointer, one after the other, and rest when it does', async ({
  page,
}) => {
  await openStill(page);
  const pip = await page.getByTestId('pip').boundingBox();
  if (pip === null) throw new Error('no Pip');

  await page.mouse.move(pip.x - 300, pip.y + pip.height + 60);
  await page.clock.runFor(80);
  const [quick, slow] = await gaze(page);
  // Both are on their way, down and to the left, and the right eye is behind.
  expect(quick?.x).toBeLessThan(-2);
  expect(slow?.x).toBeLessThan(0);
  expect(quick?.x).toBeLessThan((slow?.x ?? 0) - 1);
  expect(quick?.y).toBeGreaterThan(0);

  // Straight below the head they squint, since each looks from its own place.
  await page.mouse.move(pip.x + pip.width * 0.43, pip.y + pip.height * 0.6);
  await page.clock.runFor(1200);
  const [left, right] = await gaze(page);
  expect(left?.x).toBeGreaterThan(1);
  expect(right?.x).toBeLessThan(-1);

  // Only the eyes: the body and head keep still.
  const head = page.locator('[data-testid="pip"] [data-part="head"]');
  await expect(head).toHaveAttribute('transform', 'translate(0 0) rotate(0 190 256)');
  await page.clock.runFor(1000);
  expect(await gaze(page)).toEqual([left, right]);
  await page.clock.runFor(1500);
  expect(await gaze(page)).toEqual(AT_REST);
});

test('a file that is held matters more than the pointer', async ({ page }) => {
  await openStill(page);
  const pip = await page.getByTestId('pip').boundingBox();
  if (pip === null) throw new Error('no Pip');
  const y = Math.round(pip.y + pip.height + 60);
  await page.mouse.move(pip.x - 200, y);
  await page.clock.runFor(300);
  // Browsers keep sending this. The slower eye finds the file a moment after the first one.
  for (let i = 0; i < 3; i++) {
    await drag(page, 'dragover', Math.round(pip.x + pip.width) - 4, y);
    await page.clock.runFor(400);
  }
  const watching = await gaze(page);
  expect(watching[0]?.x).toBeGreaterThan(1);
  // Neither the pointer nor its timer, which runs out during this, turns the eyes away.
  await page.mouse.move(pip.x - 250, y);
  for (let i = 0; i < 5; i++) {
    await drag(page, 'dragover', Math.round(pip.x + pip.width) - 4, y);
    await page.clock.runFor(400);
    expectSameGaze(await gaze(page), watching);
  }
});

/** Counts frames asked for and parts of any Pip redrawn, from now on. */
async function countWork(page: Page): Promise<() => Promise<{ frames: number; drawn: number }>> {
  await page.evaluate(() => {
    const work = { frames: 0, drawn: 0 };
    Object.assign(window, { work });
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => {
      work.frames++;
      return ask(run);
    };
    const watcher = new MutationObserver((changes) => {
      work.drawn += changes.length;
    });
    for (const svg of document.querySelectorAll('.pip-stage svg')) {
      watcher.observe(svg, { attributes: true, subtree: true });
    }
  });
  return () =>
    page.evaluate(() => (window as unknown as { work: { frames: number; drawn: number } }).work);
}

const wave = async (page: Page) => {
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(100 + i * 40, 200 + (i % 2) * 90);
    await page.clock.runFor(60);
  }
};

const cloud = (page: Page) => page.locator('.pip-cloud');

test('once, an upload drifts by as a cloud, the eyes go with it, and the tongue gets it', async ({
  page,
}) => {
  await page.goto('/');
  await expect(cloud(page)).toHaveAttribute('data-state', 'drifting');
  await expect(cloud(page)).toBeVisible();
  // It comes from the left here. Both eyes find it, each in its own time.
  await expect.poll(async () => (await gaze(page)).every(({ x }) => x < -5)).toBe(true);
  // The headline and everything else is there already, and can be used.
  await page.getByText('JPG', { exact: true }).first().click();
  await expect(page.getByRole('radio', { name: 'JPG' })).toBeChecked();

  // For less than half a second, so this looks in every frame.
  await page.waitForFunction(() => document.querySelector('.pip-stage .pip-tongue') !== null);
  await expect(cloud(page)).toHaveAttribute('data-state', 'gone');
  await expect(cloud(page)).toBeHidden();
  await expect(page.locator('.pip-tongue')).toHaveCount(0);
  await expect(drawing(page)).not.toHaveAttribute('data-busy');

  // Not again after a visit to another tool, and nothing is stored to remember that.
  await page.getByRole('button', { name: 'All tools' }).click();
  await page.getByRole('link', { name: 'Merge PDF' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: /merge/i })).toBeVisible();
  await page.goBack();
  await expect(drawing(page)).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await cloud(page).getAttribute('data-state')).toBeNull();
  await expect(cloud(page)).toBeHidden();
  const stored = () => [localStorage.length, sessionStorage.length, document.cookie];
  expect(await page.evaluate(stored)).toEqual([0, 0, '']);
});

for (const [width, height] of [
  [320, 640],
  [360, 740],
  [390, 844],
  [430, 932],
  [540, 800],
  [768, 1024],
  [1024, 768],
  [1440, 900],
] as const) {
  test(`the cloud and the tongue touch no words at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(drawing(page)).toBeVisible();
    const { frames, touched } = await page.evaluate(async () => {
      const cloud = document.querySelector<HTMLElement>('.pip-cloud');
      if (cloud === null) throw new Error('no cloud');
      const words = () => {
        const found: [string, DOMRect][] = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
          if (node.textContent?.trim() === '') continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const box of range.getClientRects()) found.push([node.textContent ?? '', box]);
        }
        for (const one of document.querySelectorAll('a, button, input')) {
          found.push([one.outerHTML.slice(0, 80), one.getBoundingClientRect()]);
        }
        return found.filter(([, box]) => box.width > 1 && box.top < innerHeight);
      };
      const touched = new Set<string>();
      let frames = 0;
      while (cloud.dataset['state'] !== 'gone') {
        await new Promise(requestAnimationFrame);
        if (cloud.dataset['state'] === undefined) continue;
        frames++;
        const parts = document.querySelectorAll('.pip-cloud > svg, .pip-stage .pip-tongue > *');
        const boxes = [...parts].map((part) => part.getBoundingClientRect());
        for (const [text, box] of words()) {
          const near = boxes.some(
            (part) =>
              box.left < part.right &&
              box.right > part.left &&
              box.top < part.bottom &&
              box.bottom > part.top,
          );
          if (near) touched.add(text);
        }
        if (document.documentElement.scrollWidth > innerWidth) touched.add('sideways scrolling');
      }
      return { frames, touched: [...touched] };
    });
    expect(frames).toBeGreaterThan(20);
    expect(touched).toEqual([]);
  });
}

test('a file chases the cloud away', async ({ page }) => {
  await page.goto('/');
  await expect(cloud(page)).toHaveAttribute('data-state', 'drifting');
  await drag(page, 'dragover', 200, 500);
  await expect(cloud(page)).toHaveAttribute('data-state', 'gone');
  await expect(cloud(page)).toBeHidden();
  await expect(panel(page)).toHaveAttribute('data-skin', 'jpg');
  await drag(page, 'drop', 200, 500);
  await expect(page.locator('.pip-file')).toBeAttached();
  await expect(page.getByRole('listitem').filter({ hasText: 'holiday.jpg' })).toBeVisible();
  await expect(page.locator('.pip-overlay')).toHaveCount(0);
});

test('leaving the page while the cloud drifts draws nothing broken', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="/merge"]').first()).toBeAttached();
  const { frames, broken } = await page.evaluate(async () => {
    const stage = document.querySelector('[data-testid="pip"]');
    const pip = stage?.querySelector('svg');
    const cloud = document.querySelector<HTMLElement>('.pip-cloud');
    const link = document.querySelector<HTMLElement>('a[href="/merge"]');
    if (stage === null || pip == null || cloud === null || link === null) {
      throw new Error('not the home page');
    }
    if (!stage.contains(cloud)) throw new Error('the cloud is somewhere else');
    const waiting = new Map<number, FrameRequestCallback>();
    const ask = window.requestAnimationFrame.bind(window);
    const forget = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (run) => {
      const id = ask((time) => {
        waiting.delete(id);
        run(time);
      });
      waiting.set(id, run);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      waiting.delete(id);
      forget(id);
    };
    while (cloud.dataset['state'] !== 'drifting') await new Promise((done) => ask(done));
    while (waiting.size === 0) await new Promise((done) => ask(done));

    // The page is taken away first, and Pip is stopped a moment later. Now and then a frame falls in
    // between, just when Pip measures its place again. So this takes Pip and the cloud off the page
    // by itself, and runs the frames that are due.
    const place = document.createComment('');
    stage.replaceWith(place);
    const now = performance.now.bind(performance);
    performance.now = () => now() + 401;
    const due = [...waiting];
    for (const [id, run] of due) {
      window.cancelAnimationFrame(id);
      run(performance.now());
    }
    const frames = due.length;
    const values = [...pip.querySelectorAll('*')].flatMap((part) =>
      [...part.attributes].map(({ name, value }) => `${name}: ${value}`),
    );
    // Back in its place, for the page to be left as usual.
    place.replaceWith(stage);
    link.click();
    return { frames, broken: values.filter((value) => value.includes('NaN')) };
  });
  // Otherwise this test no longer shows anything.
  expect(frames).toBeGreaterThan(0);
  expect(broken).toEqual([]);
  await expect(page.getByRole('heading', { level: 1, name: /merge/i })).toBeVisible();
});

test('the cloud waits until Pip can be seen, and stays away with reduced motion', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await page.evaluate(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  });
  await page.waitForTimeout(1500);
  expect(await cloud(page).getAttribute('data-state')).toBeNull();
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await expect(cloud(page)).toHaveAttribute('data-state', 'drifting', { timeout: 6000 });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(drawing(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await cloud(page).getAttribute('data-state')).toBeNull();
  await expect(cloud(page)).toBeHidden();
});

test('nothing is drawn for a pointer when Pip can’t be seen', async ({ page }) => {
  await openStill(page);
  const work = await countWork(page);
  await wave(page);
  expect((await work()).drawn).toBeGreaterThan(5);
  await page.clock.runFor(4000);

  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  await expect(page.getByTestId('pip')).not.toBeInViewport();
  // A frame or two for the browser to say so.
  await page.waitForTimeout(300);
  await page.clock.runFor(100);
  let before = await work();
  await wave(page);
  expect(await work()).toEqual(before);

  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expect(page.getByTestId('pip')).toBeInViewport();
  await page.waitForTimeout(300);
  await page.clock.runFor(4000);
  before = await work();
  await wave(page);
  expect((await work()).drawn).toBeGreaterThan(before.drawn + 5);
  await page.clock.runFor(4000);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
  });
  before = await work();
  await wave(page);
  expect(await work()).toEqual(before);
});

test('with reduced motion the eyes stay still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Browsers say when they like that Pip is in view. Here it is while the work is being counted.
  await page.addInitScript(() => {
    const Real = IntersectionObserver;
    window.IntersectionObserver = class extends Real {
      constructor(tell: IntersectionObserverCallback) {
        super((entries, observer) => {
          Object.assign(window, {
            tellPip: () => {
              tell(entries, observer);
            },
          });
        });
      }
    };
  });
  await openStill(page);
  const work = await countWork(page);
  await page.waitForFunction(() => 'tellPip' in window);
  await page.evaluate(() => {
    (window as unknown as { tellPip: () => void }).tellPip();
  });
  await wave(page);
  await page.clock.runFor(4000);
  expect(await work()).toEqual({ frames: 0, drawn: 0 });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the eyes glance at a tap, and then rest', async ({ page }) => {
    await openStill(page);
    const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
    if (heading === null) throw new Error('no heading');
    await page.touchscreen.tap(heading.x + 10, heading.y + 10);
    await page.clock.runFor(700);
    const [left, right] = await gaze(page);
    expect(left?.x).toBeLessThan(-2);
    expect(right?.x).toBeLessThan(-2);
    await page.clock.runFor(1500);
    expect(await gaze(page)).toEqual(AT_REST);
  });
});

test('a file that is taken away again changes nothing', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect(drawing(page)).toBeVisible();
  await page.clock.pauseAt(60_000);
  // Browsers keep sending this for as long as a file is held, so one that comes too early is no loss.
  await expect(async () => {
    await drag(page, 'dragover', 200, 300);
    await expect(panel(page)).toHaveAttribute('data-skin', /./, { timeout: 500 });
  }).toPass();
  // Nothing more is heard of it, as when it's carried out of the window.
  await page.clock.runFor(1600);
  await expect(panel(page)).not.toHaveAttribute('data-skin');
  await expect(drawing(page)).not.toHaveAttribute('data-busy');
  await expect(page.getByRole('heading', { name: 'Drop pictures here.' })).toBeVisible();
});

test('a picked file is fetched from the button, and Pip shows how it went', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const tongue = await watchForTongue(page);
  await page.getByTestId('file-input').setInputFiles(SCENE);
  await expect.poll(tongue).toBe(true);
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await expect(small(page)).toHaveAttribute('data-mood', 'success');
  await expect(page.locator('.pip-overlay')).toHaveCount(0);
  await expect(small(page)).not.toHaveAttribute('data-mood');

  await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/cmyk.jpg');
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await expect(small(page)).toHaveAttribute('data-mood', 'error');
});

test('Pip does not celebrate a run that was cancelled', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(SCENE);
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await expect(small(page)).toHaveAttribute('data-mood', 'success');
  await expect(small(page)).not.toHaveAttribute('data-mood');
  // One is done already. The others are stopped at once.
  await page.getByTestId('file-input').setInputFiles(Array<string>(6).fill(SCENE));
  await expect(page.getByRole('button', { name: /^Convert 6 files/ })).toBeEnabled();
  // Pressed from inside the page, since files this small are done before a real click gets there.
  await page.evaluate(async () => {
    const button = (name: string) =>
      [...document.querySelectorAll('button')].find((each) => each.textContent.startsWith(name));
    button('Convert 6')?.click();
    while (button('Cancel all') === undefined) await new Promise((next) => setTimeout(next));
    button('Cancel all')?.click();
  });
  await expect(page.getByRole('button', { name: /^Convert \d files? to/ })).toBeVisible();
  await expect(small(page)).not.toHaveAttribute('data-mood');
});

test('with reduced motion there is no tongue, and poses change without movement', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const tongue = await watchForTongue(page);
  await page.getByTestId('file-input').setInputFiles(SCENE);
  const arm = page.locator('[data-testid="pip-result"] [data-part="leftArm"]');
  const holding = (await arm.getAttribute('d')) ?? '';
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await expect(small(page)).toHaveAttribute('data-mood', 'success');
  await expect(arm).not.toHaveAttribute('d', holding);
  const raised = await arm.getAttribute('d');
  await page.waitForTimeout(600);
  expect(await arm.getAttribute('d')).toBe(raised);
  expect(await tongue()).toBe(false);
});

/** What Chromium writes down about its own work. Times are in microseconds. */
interface Trace {
  traceEvents: {
    name: string;
    ts: number;
    dur?: number;
    args: {
      elementCount?: number;
      data?: { type?: string };
      beginData?: { dirtyObjects?: number };
    };
  }[];
}

test('a file joins the list without work on the rest of the page', async ({
  browser,
  browserName,
  page,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium says what it restyles and lays out');
  await page.goto('/');
  await waitUntilSavedOffline(page);
  const elements = await page.locator('*').count();

  await browser.startTracing(page);
  await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.png');
  await expect(small(page)).toBeVisible();
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString()) as Trace;

  // A style rule such as `.panel ~ *` would restyle everything after the panel for each new file.
  // Only the list and the small Pip are new, and together they are about half of what was there.
  const restyled = traceEvents
    .filter(({ name }) => name === 'UpdateLayoutTree')
    .map(({ args }) => args.elementCount ?? 0);
  expect(Math.max(...restyled)).toBeGreaterThan(0);
  expect(Math.max(...restyled)).toBeLessThan(elements);

  // Asking for a size as the list appears would make the browser lay it out then, and once more.
  const added = traceEvents.find(
    ({ name, args }) => name === 'EventDispatch' && args.data?.type === 'change',
  );
  const [start, end] = [added?.ts ?? 0, (added?.ts ?? 0) + (added?.dur ?? 0)];
  expect(end).toBeGreaterThan(start);
  const early = traceEvents
    .filter(({ name, ts }) => name === 'Layout' && ts > start && ts < end)
    .map(({ args }) => args.beginData?.dirtyObjects ?? 0);
  expect(Math.max(0, ...early)).toBeLessThan(20);
});

test('the place of the small Pip is kept until it is drawn', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.png');
  const place = page.getByTestId('pip-result');
  const drawn = await small(page).boundingBox();
  expect(drawn?.height).toBeGreaterThan(50);
  await small(page).evaluate((svg) => {
    svg.style.display = 'none';
  });
  expect((await place.boundingBox())?.height).toBeCloseTo(drawn?.height ?? 0, 0);
});

test('following the pointer stays smooth on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  await page.goto('/');
  await expect(drawing(page)).toBeVisible();
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const rounds = await page.evaluate(async () => {
    const all: number[][] = [];
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    for (let round = 0; round < 3; round++) {
      const lengths: number[] = [];
      all.push(lengths);
      const start = await frame();
      let last = start;
      while (last - start < 1500) {
        // A fast mouse reports many places in each frame.
        for (let i = 0; i < 8; i++) {
          const angle = (last - start) / 150 + i / 20;
          const [clientX, clientY] = [600 + 400 * Math.cos(angle), 350 + 250 * Math.sin(angle)];
          const init = { bubbles: true, pointerType: 'mouse', clientX, clientY };
          document.body.dispatchEvent(new PointerEvent('pointermove', init));
        }
        const now = await frame();
        lengths.push(now - last);
        last = now;
      }
    }
    return all;
  });
  const p95 = rounds.map(
    (frames) => [...frames].sort((a, b) => a - b)[Math.floor((frames.length - 1) * 0.95)] ?? 0,
  );
  const report = `6x CPU, following: p95 ${p95.map((ms) => ms.toFixed(1)).join(', ')}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  expect(Math.min(...p95)).toBeLessThan(34);
});

test('the cloud drifts and is caught smoothly on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  // Saved for offline use beforehand, so that only the page itself is measured.
  await page.goto('/');
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const p95: number[] = [];
  for (let round = 0; round < 3; round++) {
    await page.reload();
    const lengths = await page.evaluate(async () => {
      const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
      const state = () => document.querySelector<HTMLElement>('.pip-cloud')?.dataset['state'];
      while (state() === undefined) await frame();
      const lengths: number[] = [];
      let last = await frame();
      while (state() !== 'gone') {
        const now = await frame();
        lengths.push(now - last);
        last = now;
      }
      return lengths.sort((a, b) => a - b);
    });
    p95.push(lengths[Math.floor((lengths.length - 1) * 0.95)] ?? 0);
  }
  const report = `6x CPU, cloud: p95 ${p95.map((ms) => ms.toFixed(1)).join(', ')}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  expect(Math.min(...p95)).toBeLessThan(51);
});

test('catching a file stays smooth on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  await page.goto('/');
  await expect(drawing(page)).toBeVisible();
  // Saving megabytes for offline use at the same time would be measured too.
  await waitUntilSavedOffline(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  // A file is waved about for a second and dropped, three times.
  const rounds = await page.evaluate(async () => {
    const all: number[][] = [];
    const data = new DataTransfer();
    data.items.add(new File(['x'], 'holiday.jpg', { type: 'image/jpeg' }));
    const send = (kind: string, clientX: number, clientY: number) => {
      const init = { bubbles: true, cancelable: true, clientX, clientY, dataTransfer: data };
      document.querySelector('.drop-panel')?.dispatchEvent(new DragEvent(kind, init));
    };
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    for (let round = 0; round < 3; round++) {
      const lengths: number[] = [];
      all.push(lengths);
      const start = await frame();
      let last = start;
      let dropped = false;
      while (last - start < 2400) {
        const share = (last - start) / 1000;
        if (share < 1) send('dragover', 100 + 600 * share, 300 + 300 * share);
        else if (!dropped) {
          dropped = true;
          send('drop', 700, 600);
        }
        const now = await frame();
        lengths.push(now - last);
        last = now;
      }
    }
    return all;
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const share = (frames: number[], part: number) =>
    [...frames].sort((a, b) => a - b)[Math.floor((frames.length - 1) * part)] ?? 0;
  const all = rounds.flat();
  const [median, p95, worst] = [0.5, 0.95, 1].map((part) => share(all, part).toFixed(1));
  const report = `6x CPU: ${String(all.length)} frames, median ${String(median)}ms, p95 ${String(p95)}ms, worst ${String(worst)}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  // Whatever else the computer is doing can only make frames longer, so the best round counts. The
  // longest frame is the one where the file joins the list, which is the app's own work.
  expect(Math.min(...rounds.map((frames) => share(frames, 0.95)))).toBeLessThan(51);
});
