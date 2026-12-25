import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const nap = (page: Page) => page.locator('.nap');
const link = (page: Page) => page.getByRole('link', { name: 'Convert a file' });

/** Scrolls to the end of the page, where Pip sleeps, and says where he is on the screen. */
async function goToPip(page: Page) {
  await page.goto('/');
  await expect(nap(page)).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  });
  await expect(nap(page)).toBeInViewport();
  const box = await nap(page).locator('> svg').boundingBox();
  if (box === null) throw new Error('no Pip');
  return box;
}

/** How far each eye is open, from 0 to 1, whether its lid shows, and where it looks. */
const eyes = (page: Page) =>
  nap(page).evaluate((element) =>
    ['left', 'right'].map((side) => {
      const style = (part: string) => {
        const drawn = element.querySelector(`[data-part="${side}${part}"]`);
        if (drawn === null) throw new Error(`no ${part}`);
        return getComputedStyle(drawn);
      };
      const [eye, lid, pupil] = [style('Eye'), style('Lid'), style('Pupil')];
      const at = new DOMMatrix(pupil.transform);
      return {
        open: Number(eye.opacity) * new DOMMatrix(eye.transform).d,
        lid: Number(lid.opacity),
        x: at.e,
        y: at.f,
      };
    }),
  );
const areOpen = async (page: Page) =>
  (await eyes(page)).every(({ open, lid }) => open > 0.95 && lid === 0);
const areShut = async (page: Page) =>
  (await eyes(page)).every(({ open, lid }) => open === 0 && lid === 1);

test('Pip wakes for a pointer that comes near, looks at it, and falls asleep again', async ({
  page,
}) => {
  const pip = await goToPip(page);
  // Far away, on the headline.
  await page.mouse.move(60, pip.y + 20);
  await page.waitForTimeout(400);
  expect(await areShut(page)).toBe(true);

  await page.mouse.move(pip.x - 40, pip.y + pip.height * 0.6);
  await expect.poll(() => areOpen(page)).toBe(true);
  await expect.poll(async () => (await eyes(page)).every(({ x }) => x < -5)).toBe(true);
  // To the other side of him. The eyes go along.
  await page.mouse.move(pip.x + pip.width - 10, pip.y + 10);
  await expect.poll(async () => (await eyes(page)).every(({ x }) => x > 5)).toBe(true);

  await page.mouse.move(60, pip.y + 20);
  await expect.poll(() => areShut(page), { timeout: 6000 }).toBe(true);
  await expect(nap(page)).not.toHaveAttribute('data-awake');
});

test('Pip wakes when the keyboard gets to the way back up', async ({ page }) => {
  await goToPip(page);
  await expect(nap(page)).not.toHaveAttribute('data-awake');
  await link(page).focus();
  await expect(nap(page)).toHaveAttribute('data-awake');
  await expect.poll(() => areOpen(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.locator('#drop-heading')).toBeInViewport();
});

test('with reduced motion Pip sleeps on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const pip = await goToPip(page);
  await page.mouse.move(pip.x + 20, pip.y + pip.height * 0.6);
  await link(page).focus();
  await page.waitForTimeout(400);
  await expect(nap(page)).not.toHaveAttribute('data-awake');
  expect(await areShut(page)).toBe(true);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('Pip wakes when you scroll to him, and for a tap', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'It can’t pretend to be a phone here');
    // A window without a mouse, which the browsers here don't have by themselves.
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query) => real(query === '(hover: none)' ? 'all' : query);
    });
    const pip = await goToPip(page);
    await expect(nap(page)).toHaveAttribute('data-awake');
    // Up, to the button.
    await expect.poll(async () => (await eyes(page)).every(({ y }) => y < -3)).toBe(true);
    await expect(nap(page)).not.toHaveAttribute('data-awake', { timeout: 6000 });
    await page.touchscreen.tap(pip.x + pip.width * 0.7, pip.y + pip.height * 0.5);
    await expect(nap(page)).toHaveAttribute('data-awake');
  });
});
