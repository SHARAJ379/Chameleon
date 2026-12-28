import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// The offline copy has no part in this, and saving it takes a while in every test.
test.use({ serviceWorkers: 'block' });

const FIXTURES = 'src/engine/fixtures/';
const convert = (page: Page) => page.getByRole('button', { name: /^Convert \d+ files? to/ });
const file = (page: Page, name: string) => page.getByRole('listitem', { name });
const position = (page: Page) => page.evaluate(() => Math.round(scrollY));

/** Chooses files with the button, as a person does. */
async function choose(page: Page, ...names: string[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles(names.map((name) => FIXTURES + name));
}

/** Waits until the page has stood still for a while. */
async function settle(page: Page): Promise<number> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const before = last;
        last = await position(page);
        return last === before;
      },
      { intervals: [300] },
    )
    .toBe(true);
  return last;
}

/** Where the header stays at the top, nothing may be behind it. */
async function expectBelowHeader(page: Page, name: string): Promise<void> {
  const [header, card] = await Promise.all([
    page.getByRole('banner').boundingBox(),
    file(page, name).boundingBox(),
  ]);
  if (header === null || card === null) throw new Error('no header or no file');
  expect(card.y).toBeGreaterThanOrEqual(header.y + header.height);
}

for (const [width, height] of [
  [390, 844],
  [360, 740],
  [1280, 800],
  [1440, 900],
] as const) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const how = reducedMotion === 'reduce' ? ', with reduced motion' : '';
    test(`a chosen file and Convert are both on the screen at ${String(width)}×${String(height)}${how}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion });
      await page.goto('/');
      await choose(page, 'scene.png');
      await expect(convert(page)).toBeInViewport({ ratio: 1 });
      await expect(file(page, 'scene.png')).toBeInViewport({ ratio: 1 });
      await settle(page);
      await expect(convert(page)).toBeInViewport({ ratio: 1 });
      await expect(file(page, 'scene.png')).toBeInViewport({ ratio: 1 });
      await expectBelowHeader(page, 'scene.png');
      // A click there gets to the button, without Playwright scrolling to it first.
      const box = await convert(page).boundingBox();
      if (box === null) throw new Error('no button');
      await expect(convert(page)).toBeEnabled();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByText('1 of 1 converted')).toBeVisible();
    });
  }
}

test('a dropped file is shown too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  // The rest of the page comes after what listens for files.
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['picture'], 'dropped.png', { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: data, cancelable: true }));
  });
  await expect(file(page, 'dropped.png')).toBeInViewport({ ratio: 1 });
  await expect(convert(page)).toBeInViewport({ ratio: 1 });
});

test('the page stays where it is if the file and Convert can be seen already', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/');
  await choose(page, 'scene.png');
  await expect(file(page, 'scene.png')).toBeInViewport({ ratio: 1 });
  // Further down, with both still on the screen, and room for the second file beside the first.
  await settle(page);
  await page.evaluate(() => {
    scrollBy({ top: 60, behavior: 'instant' });
  });
  const before = await settle(page);
  await page.getByTestId('file-input').setInputFiles(`${FIXTURES}cutout.png`);
  await expect(file(page, 'cutout.png')).toBeInViewport({ ratio: 1 });
  expect(await settle(page)).toBe(before);
});

test('Convert comes first if there is no room for both', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await choose(page, 'scene.png', 'cutout.png', 'scene.png', 'cutout.png', 'scene.png');
  await expect(convert(page)).toBeInViewport({ ratio: 1 });
  await expect(file(page, 'scene.png').first()).toBeInViewport({ ratio: 1 });
  // The next one goes to the end of the list, more than a screen below Convert.
  await page.evaluate(() => {
    scrollTo({ top: 0, behavior: 'instant' });
  });
  await choose(page, 'located.png');
  await expect(file(page, 'located.png')).toBeAttached();
  await expect(convert(page)).toBeInViewport({ ratio: 1 });
  await expect(file(page, 'located.png')).not.toBeInViewport({ ratio: 1 });
});

test('it doesn’t move the page of someone who scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  // Time only goes on when told to from here, so that the page can be caught on its way.
  await page.clock.pauseAt(60_000);
  await page.mouse.move(600, 400);
  await page.getByTestId('file-input').setInputFiles(`${FIXTURES}scene.png`);
  await expect(file(page, 'scene.png')).toBeAttached();
  await page.clock.runFor(100);
  const midway = await position(page);
  expect(midway).toBeGreaterThan(50);
  await page.mouse.wheel(0, -40);
  await expect.poll(() => position(page)).toBeLessThan(midway);
  const mine = await position(page);
  await page.clock.runFor(2000);
  expect(await position(page)).toBeLessThanOrEqual(mine);
});

test('Pip’s tongue and the file he catches move with the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
  await page.clock.pauseAt(60_000);
  await page.getByTestId('file-input').setInputFiles(`${FIXTURES}scene.png`);
  await expect(page.locator('.pip-file')).toBeAttached();
  /** Where the overlay with the tongue is, counted from Pip. */
  const apart = () =>
    page.evaluate(() => {
      const [overlay, pip] = ['.pip-overlay', '[data-testid="pip"]'].map((selector) =>
        document.querySelector(selector)?.getBoundingClientRect(),
      );
      if (overlay === undefined || pip === undefined) throw new Error('no overlay or no Pip');
      return Math.round(overlay.top - pip.top);
    });
  const before = await apart();
  await page.clock.runFor(200);
  await expect(page.locator('.pip-tongue')).toBeAttached();
  expect(await position(page)).toBeGreaterThan(100);
  expect(await apart()).toBe(before);
});

test('screen readers hear which file was added, and coming back doesn’t move the page', async ({
  page,
}) => {
  await page.goto('/');
  const said = page.locator('p.sr-only[role="status"][aria-live="polite"]');
  await choose(page, 'scene.png');
  await expect(said).toHaveText('scene.png added');
  await page
    .getByTestId('file-input')
    .setInputFiles([`${FIXTURES}cutout.png`, `${FIXTURES}scene.png`]);
  await expect(said).toHaveText('2 files added');
  await settle(page);
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: /privacy/i })
    .click();
  await expect(page).toHaveURL('/privacy');
  await page.getByRole('banner').getByRole('link', { name: 'Chameleon' }).click();
  await expect(file(page, 'cutout.png')).toBeAttached();
  expect(await settle(page)).toBe(0);
});
