import type { Page } from '@playwright/test';
import { expect, formatButton, test } from './fixtures.ts';

const fixture = (name: string) => `src/engine/fixtures/${name}`;

async function addTwoFiles(page: Page): Promise<void> {
  await page.getByTestId('file-input').setInputFiles([fixture('scene.jpg'), fixture('scene.png')]);
}

test('buttons and chips are at least 44px', async ({ page }) => {
  await page.goto('/');
  await addTwoFiles(page);
  const targets = [
    page.getByRole('button', { name: /^Switch to (dark|light) theme$/ }),
    page.getByRole('button', { name: /^Convert 2 files/ }),
    page.getByRole('button', { name: 'Clear all' }),
    page.getByRole('button', { name: /^File size and settings/ }),
    formatButton(page, 'JPG'),
  ];
  for (const target of targets) {
    const box = await target.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
});

test('the ZIP button goes busy, then shows a check, and never changes size', async ({ page }) => {
  await page.goto('/');
  await addTwoFiles(page);
  await page.getByRole('button', { name: /^Convert 2 files/ }).click();
  await expect(page.getByText('2 of 2 converted')).toBeVisible({ timeout: 30_000 });

  const zip = page.getByRole('button', { name: 'Download all as ZIP' });
  const before = await zip.evaluate((button) => ({
    width: (button as HTMLElement).offsetWidth,
    height: (button as HTMLElement).offsetHeight,
  }));
  // Record the size and state on every change, since both are over within a moment.
  await zip.evaluate((button) => {
    const log: string[] = [];
    (window as unknown as { zipLog: string[] }).zipLog = log;
    const note = () => {
      // Layout size, not the painted box, which the press squish scales.
      const { offsetWidth: width, offsetHeight: height } = button as HTMLElement;
      log.push(
        `${String(width)}x${String(height)} busy=${String(button.getAttribute('aria-busy'))} ok=${String(button.getAttribute('data-success'))}`,
      );
    };
    new MutationObserver(note).observe(button, { attributes: true });
  });
  const started = page.waitForEvent('download');
  await zip.click();
  await started;
  await expect(zip).toHaveAttribute('data-success', 'true');
  await expect(zip).not.toHaveAttribute('data-success', 'true', { timeout: 5_000 });

  const log = await page.evaluate(() => (window as unknown as { zipLog: string[] }).zipLog);
  const sizes = new Set(log.map((line) => line.split(' ')[0]));
  expect(log.some((line) => line.includes('ok=true'))).toBe(true);
  expect([...sizes]).toEqual([`${String(before.width)}x${String(before.height)}`]);
  // The name is the same all the way through, and a status message was spoken.
  await expect(zip).toHaveAccessibleName('Download all as ZIP');
  await expect(page.getByRole('status').filter({ hasText: 'ZIP ready' })).toBeAttached();
});

test('a button works from the keyboard', async ({ page }) => {
  await page.goto('/');
  await addTwoFiles(page);
  const convert = page.getByRole('button', { name: /^Convert 2 files/ });
  await convert.focus();
  await expect(convert).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('2 of 2 converted')).toBeVisible({ timeout: 30_000 });
});

test('the theme switch changes the theme and keeps a stable name pattern', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const before = await html.getAttribute('data-theme');
  await page.getByRole('button', { name: /^Switch to (dark|light) theme$/ }).click();
  await expect(html).not.toHaveAttribute('data-theme', before ?? '');
  await expect(page.locator('.theme-icon')).toHaveAttribute('data-dark', /true|false/);
});

test('with reduced motion nothing moves, and the controls still work', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await addTwoFiles(page);
  const convert = page.getByRole('button', { name: /^Convert 2 files/ });
  await convert.hover();
  await page.mouse.down();
  const style = await convert.evaluate((button) => {
    const css = getComputedStyle(button);
    return {
      scale: css.scale,
      translate: css.translate,
      ripples: getComputedStyle(button.getElementsByClassName('btn-ripples')[0] ?? button).display,
    };
  });
  await page.mouse.up();
  expect(style).toEqual({ scale: 'none', translate: 'none', ripples: 'none' });
  await expect(page.getByText('2 of 2 converted')).toBeVisible({ timeout: 30_000 });
});

test('a button is fully visible as soon as it can be used', async ({ page }) => {
  await page.goto('/');
  await addTwoFiles(page);
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    const opacity = await page.getByRole('button', { name: 'Clear all' }).evaluate((element) => {
      const button = element as HTMLButtonElement;
      button.disabled = true;
      const off = getComputedStyle(button).opacity;
      button.disabled = false;
      return { off, on: getComputedStyle(button).opacity };
    });
    expect(opacity, reducedMotion).toEqual({ off: '0.5', on: '1' });
  }
});

test('press and ripple stay smooth on a CPU slowed six times', async ({
  page,
  browserName,
}, info) => {
  test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
  await page.goto('/');
  await addTwoFiles(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });

  await page.evaluate(() => {
    const frames: number[] = [];
    (window as unknown as { frames: number[] }).frames = frames;
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const button = page.getByRole('button', { name: 'Clear all' });
  const box = await button.boundingBox();
  if (box === null) throw new Error('no button');
  // Hover, press (starts a ripple), release, for the length of the whole animation, five times over.
  for (let round = 0; round < 5; round += 1) {
    await page.mouse.move(box.x + 10 + round * 8, box.y + 12);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up({ clickCount: 0 });
    await page.mouse.move(box.x - 40, box.y - 40);
    await page.waitForTimeout(500);
  }
  const frames = await page.evaluate(() => (window as unknown as { frames: number[] }).frames);
  const sorted = [...frames].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const worst = sorted.at(-1) ?? 0;
  const report = `6x CPU: ${String(frames.length)} frames, median ${median.toFixed(1)}ms, p95 ${p95.toFixed(1)}ms, worst ${worst.toFixed(1)}ms`;
  console.log(report);
  info.annotations.push({ type: 'performance', description: report });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // A frame over 100ms would be a visible stall.
  expect(p95).toBeLessThan(100);
});
