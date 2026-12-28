import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, formatButton, splitUnits, test } from './fixtures.ts';

// The offline copy has no part in this, and saving it takes a while in every test.
test.use({ serviceWorkers: 'block' });

const add = (page: Page, ...names: string[]) =>
  page.getByTestId('file-input').setInputFiles(names.map((name) => `src/engine/fixtures/${name}`));
const row = (page: Page) => page.getByRole('button', { name: /^File size and settings/ });
const settings = (page: Page) => page.getByRole('group', { name: 'Conversion options' });
const convert = (page: Page) => page.getByRole('button', { name: /^Convert \d+ files? to/ });
const bar = (page: Page) => page.locator('.convert-bar');

async function show(page: Page, open: boolean): Promise<void> {
  if ((await row(page).getAttribute('aria-expanded')) !== String(open)) await row(page).click();
  await expect(row(page)).toHaveAttribute('aria-expanded', String(open));
}

/** Every kind of setting changed, so that every field is on the page. */
async function changeSettings(page: Page): Promise<void> {
  await page.getByLabel('Keep each file under a size').check();
  await page.getByLabel('Largest size in KB').fill('50');
  await page.getByLabel('Resize').selectOption('pixels');
  await page.getByLabel('Width').fill('200');
  await page.getByLabel('Height').fill('230');
  await page.getByLabel('Color').selectOption('grayscale');
}

/**
 * Scrolls through the whole page. Lists what the bar covers, and where Convert is out of reach. The
 * screen begins below the header, where that stays at the top.
 */
const scan = (page: Page) =>
  page.evaluate(() => {
    const strip = document.querySelector('.convert-bar');
    const button = strip?.querySelector('button');
    const area = strip?.parentElement;
    const header = document.querySelector('header');
    if (!strip || !button || !area || !header) throw new Error('no bar or no header');
    const others = {
      Pip: '.pip-stage',
      'a file': 'main li',
      'a button after it': '.after-convert-bar button',
      'the privacy panel': '[aria-labelledby="privacy-heading"]',
      'the drop panel': '.drop-panel',
      'a heading': 'h1, h2',
      'the update message': '.update-toast > *',
    };
    const covered = new Set<string>();
    const outOfReach: number[] = [];
    let positions = 0;
    for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight; y += 8) {
      window.scrollTo({ top: y, behavior: 'instant' });
      const box = strip.getBoundingClientRect();
      for (const [name, selector] of Object.entries(others)) {
        for (const other of document.querySelectorAll(selector)) {
          const { left, right, top, bottom } = other.getBoundingClientRect();
          const overlaps =
            Math.min(right, box.right) - Math.max(left, box.left) > 1 &&
            Math.min(bottom, box.bottom) - Math.max(top, box.top) > 1;
          if (overlaps) covered.add(name);
        }
      }
      // From where the bar fits below the top of the settings, until their end has gone past.
      const start = Math.max(0, header.getBoundingClientRect().bottom);
      if (area.getBoundingClientRect().top > innerHeight - box.height || box.top < start) continue;
      positions += 1;
      const { left, right, top, bottom } = button.getBoundingClientRect();
      const seen = [
        [left + 12, top + 6],
        [right - 12, bottom - 6],
      ].every(([x = 0, at = 0]) => button.contains(document.elementFromPoint(x, at)));
      if (!seen) outOfReach.push(y);
    }
    return { covered: [...covered], outOfReach, positions };
  });

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [740, 360],
  [1280, 800],
] as const) {
  test(`Convert stays in reach and covers nothing at ${String(width)}×${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await add(page, 'scene.png', 'cutout.png');
    // Open at first only where there is room.
    await expect(row(page)).toHaveAttribute('aria-expanded', String(width === 1280));
    await expect(convert(page)).toBeEnabled();
    for (const open of [false, true]) {
      await show(page, open);
      if (open) await changeSettings(page);
      const { covered, outOfReach, positions } = await scan(page);
      expect(covered).toEqual([]);
      expect(outOfReach).toEqual([]);
      expect(positions).toBeGreaterThan(open ? 40 : 10);
    }
    // It works from there, with every setting still above it.
    await row(page).evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
    });
    await convert(page).click();
    await expect(page.getByText('2 of 2 converted')).toBeVisible({ timeout: 30_000 });
    // The file it moved to has room for its Download button, and its name isn't under the header.
    await expect(page.getByRole('link', { name: 'Download' }).first()).toBeInViewport({ ratio: 1 });
    const [file, header] = await Promise.all([
      page.getByRole('listitem', { name: 'scene.png' }).boundingBox(),
      page.getByRole('banner').boundingBox(),
    ]);
    if (file === null || header === null) throw new Error('no file or no header');
    expect(file.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect((await scan(page)).covered).toEqual([]);
    expect(await splitUnits(page)).toEqual([]);
  });
}

test('the folded row names every change, and works by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await add(page, 'scene.png');
  await expect(row(page)).toHaveAccessibleName(
    'File size and settings Quality 80, same dimensions',
  );
  await expect(row(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(settings(page)).toHaveCount(0);
  const scanAxe = async () => (await new AxeBuilder({ page }).analyze()).violations;
  expect(await scanAxe()).toEqual([]);

  await row(page).focus();
  await page.keyboard.press('Enter');
  await expect(row(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(settings(page)).toBeVisible();
  // What it opens is what it says that it controls, and is next in line for the keyboard.
  expect(await row(page).getAttribute('aria-controls')).toBe(
    await settings(page).getAttribute('id'),
  );
  await expect(row(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Quality')).toBeFocused();
  await changeSettings(page);
  expect(await scanAxe()).toEqual([]);

  await row(page).focus();
  await page.keyboard.press('Space');
  await expect(settings(page)).toHaveCount(0);
  await expect(row(page)).toHaveAccessibleName(
    'File size and settings Under 50 KB, 200 × 230, grayscale',
  );
  // All of it can be seen, however long it is.
  await formatButton(page, 'JPG').click();
  await show(page, true);
  await page.getByLabel('Make the picture smaller').uncheck();
  await page.getByLabel('Stretch to exactly this size').check();
  await page.getByLabel('Keep camera and location details').check();
  await show(page, false);
  const summary = page.getByText('camera and location details kept');
  await expect(summary).toContainText('Under 50 KB, not shrunk to fit, stretched to 200 × 230');
  expect(await summary.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true);
  expect(await splitUnits(page)).toEqual([]);
});

test('the settings stay as they were left while files are added, and nothing is saved', async ({
  page,
}) => {
  const expectOpen = (open: boolean) =>
    expect(row(page)).toHaveAttribute('aria-expanded', String(open));
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await add(page, 'scene.png');
  await expectOpen(false);
  // Turning the phone doesn't open them, and neither does a larger window.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expectOpen(false);
  await page.setViewportSize({ width: 360, height: 640 });

  for (const open of [true, false, true]) {
    await show(page, open);
    await add(page, 'scene.jpg');
    await expectOpen(open);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(row(page)).toHaveCount(0);
    await add(page, 'scene.png');
    await expectOpen(open);
  }
  // Also after a look at another tool.
  await page.getByRole('link', { name: /^Merge PDF/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Merge PDF' })).toBeVisible();
  await page.getByRole('link', { name: 'Chameleon', exact: true }).click();
  await expectOpen(true);

  const saved = await page.evaluate(() => [
    ...Object.keys(localStorage),
    ...Object.keys(sessionStorage),
  ]);
  expect(saved).toEqual([]);
  await page.reload();
  await add(page, 'scene.png');
  await expectOpen(false);
});

/** Where the control with the focus is, and the bar. */
const places = (page: Page) =>
  page.evaluate(() => {
    const field = document.activeElement?.getBoundingClientRect();
    const box = document.querySelector('.convert-bar')?.getBoundingClientRect();
    if (field === undefined || box === undefined) throw new Error('no field or no bar');
    return { top: field.top, bottom: field.bottom, bar: box.top, screen: innerHeight };
  });

for (const [width, height] of [
  [360, 640],
  [360, 420],
  [740, 360],
] as const) {
  test(`Tab never leads behind the bar at ${String(width)}×${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await add(page, 'scene.png');
    await show(page, true);
    await changeSettings(page);
    const count = await settings(page).locator('input:enabled, select').count();
    expect(count).toBeGreaterThan(9);
    await row(page).focus();
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let step = 0; step < count; step += 1) {
        await page.keyboard.press(key);
        const name = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90));
        const { top, bottom, bar: edge, screen } = await places(page);
        expect(Math.round(top), name).toBeGreaterThanOrEqual(0);
        expect(Math.round(bottom), name).toBeLessThanOrEqual(Math.round(Math.min(edge, screen)));
      }
      // On to Convert, or back to the row.
      await page.keyboard.press(key);
      await expect(key === 'Tab' ? convert(page) : row(page)).toBeFocused();
    }
  });
}

for (const keyboard of ['over the page', 'that shrinks the page'] as const) {
  for (const [width, height] of [
    [360, 640],
    [740, 360],
  ] as const) {
    test(`a field being typed in isn’t covered at ${String(width)}×${String(height)}, with a keyboard ${keyboard}`, async ({
      page,
    }) => {
      // No browser shows its keyboard to a test, so this does to the page what a keyboard does.
      await page.addInitScript(() => {
        const view = new EventTarget();
        const state = window as unknown as { keyboard: number };
        state.keyboard = 0;
        Object.defineProperties(view, {
          height: { get: () => innerHeight - state.keyboard },
          scale: { value: 1 },
        });
        Object.defineProperty(window, 'visualViewport', { value: view });
        addEventListener('resize', () => view.dispatchEvent(new Event('resize')));
      });
      const toggleKeyboard = async (open: boolean) => {
        const taken = open ? Math.round(height * 0.5) : 0;
        if (keyboard === 'that shrinks the page') {
          await page.setViewportSize({ width, height: height - taken });
          return;
        }
        await page.evaluate((pixels) => {
          (window as unknown as { keyboard: number }).keyboard = pixels;
          window.visualViewport?.dispatchEvent(new Event('resize'));
        }, taken);
      };

      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await add(page, 'scene.png');
      await show(page, true);
      await changeSettings(page);
      for (const label of ['Largest size in KB', 'Width', 'Height']) {
        const field = page.getByLabel(label);
        await field.focus();
        await expect(bar(page)).toHaveCSS('position', 'sticky');
        await toggleKeyboard(true);
        await expect(bar(page)).not.toHaveCSS('position', 'sticky');
        await field.pressSequentially('0');
        const { bottom, bar: edge } = await places(page);
        expect(bottom).toBeLessThanOrEqual(edge);
        // Closing the keyboard brings Convert back, even with the field still chosen.
        await toggleKeyboard(false);
        await expect(field).toBeFocused();
        await expect(bar(page)).toHaveCSS('position', 'sticky');
      }
      // A keyboard that is open for something else is no reason to move.
      await toggleKeyboard(true);
      await row(page).focus();
      await expect(bar(page)).toHaveCSS('position', 'sticky');
    });
  }
}

test('Convert stays clear of a phone’s home indicator and notch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told about them');
  const session = await page.context().newCDPSession(page);
  const setInsets = (top: number, right: number, bottom: number, left: number) =>
    session.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top, right, bottom, left },
    });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The areas of an iPhone 15, upright and on its side.
  for (const [width, height, side, below] of [
    [393, 852, 0, 34],
    [852, 393, 59, 21],
  ] as const) {
    await page.setViewportSize({ width, height });
    await setInsets(0, 0, 0, 0);
    await page.goto('/');
    await add(page, 'scene.png', 'scene.jpg');
    await show(page, true);
    await row(page).evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
    });
    const places = () =>
      page.evaluate(() => {
        const button = document.querySelector('.convert-bar button')?.getBoundingClientRect();
        const file = document.querySelector('main li')?.getBoundingClientRect();
        // What is right at the edge, beside the indicator. The settings must not show there.
        const edge = document.elementFromPoint(innerWidth / 2, innerHeight - 2);
        return {
          bottom: button?.bottom ?? Infinity,
          left: button?.left ?? 0,
          files: (file?.top ?? 0) + scrollY,
          edge: edge?.closest('.convert-bar') === null ? 'something else' : 'the bar',
        };
      });
    const without = await places();
    await setInsets(0, side, below, side);
    await expect.poll(async () => (await places()).bottom).toBeLessThanOrEqual(height - below);
    const beside = await places();
    expect(beside.edge).toBe('the bar');
    expect(beside.left).toBeGreaterThanOrEqual(side);
    // Safari changes the lower area while the page scrolls, which must not push the files around.
    await setInsets(0, 0, below, 0);
    await expect.poll(async () => (await places()).left).toBe(without.left);
    expect((await places()).files).toBe(without.files);
    // At the bar's own place in the page, everything after it can be used as always.
    const { covered, outOfReach } = await scan(page);
    expect({ covered, outOfReach }).toEqual({ covered: [], outOfReach: [] });
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(row(page)).toHaveCount(0);
  }
});

/** Opens the settings on a phone and scrolls to their start, a long way above the file. */
async function openSettings(page: Page): Promise<void> {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await add(page, 'scene.png');
  await show(page, true);
  await expect(convert(page)).toBeEnabled();
  await row(page).evaluate((element) => {
    element.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
}
const position = (page: Page) => page.evaluate(() => Math.round(scrollY));

test('Convert moves the page to the file and stops there, at once with reduced motion', async ({
  page,
}) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    await openSettings(page);
    const start = await position(page);
    // Far enough to see the whole file with 144 pixels below it, but never past its top.
    const distance = await page.getByRole('listitem', { name: 'scene.png' }).evaluate((file) => {
      const { top, bottom } = file.getBoundingClientRect();
      return Math.min(top, bottom + 144 - document.documentElement.clientHeight);
    });
    expect(distance).toBeGreaterThan(300);
    await page.evaluate(() => {
      const seen = [scrollY];
      (window as unknown as { seen: number[] }).seen = seen;
      const note = () => {
        if (seen.at(-1) !== scrollY) seen.push(scrollY);
        requestAnimationFrame(note);
      };
      note();
    });
    await convert(page).click();
    await expect(page.getByText('1 of 1 converted')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download' })).toBeInViewport({ ratio: 1 });
    // It gets there however slow the computer is, and then stays there.
    const isThere = async () => Math.abs((await position(page)) - start - distance) <= 1;
    await expect.poll(isThere).toBe(true);
    await page.waitForTimeout(600);
    expect(await isThere()).toBe(true);
    // With reduced motion there is one jump: where it was, and where it is.
    const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
    if (reducedMotion === 'reduce') expect(seen).toHaveLength(2);
  }
});

test('Convert doesn’t move the page of someone who scrolls', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await openSettings(page);
  // Time only goes on when told to from here, so that the page can be caught on its way.
  await page.clock.pauseAt(60_000);
  const start = await position(page);
  const box = await convert(page).boundingBox();
  if (box === null) throw new Error('no button');
  await page.mouse.click(box.x + 20, box.y + 20);
  await page.clock.runFor(100);
  const midway = await position(page);
  expect(midway).toBeGreaterThan(start + 50);
  await page.clock.runFor(50);
  expect(await position(page)).toBeGreaterThan(midway);

  const before = await position(page);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => position(page)).toBeLessThan(before);
  await page.clock.runFor(2000);
  await expect(page.getByText('1 of 1 converted')).toBeAttached();
  await page.clock.runFor(2000);
  expect(await position(page)).toBeLessThan(before);
});
