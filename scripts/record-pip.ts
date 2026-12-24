/**
 * Films Pip catching a file and following the pointer, for looking at the movement. Run `npm run build` first.
 *
 *   node scripts/record-pip.ts <folder>
 *
 * Time is stepped by hand, one frame at a time, so the frames are exact however slow the computer is.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { preview } from 'vite';

const FRAME = 1000 / 60;
const folder = process.argv[2];
if (folder === undefined) throw new Error('Say which folder to write to');

const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
const url = server.resolvedUrls?.local[0] ?? '';
const browser = await chromium.launch();

async function open(width: number, height: number, touch = false): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.goto(url);
  await page.getByTestId('pip').waitFor();
  await page.clock.pauseAt(60_000);
  return page;
}

/** Moves the page's clock and every CSS and Web Animation on by one frame. */
async function step(page: Page): Promise<void> {
  await page.clock.runFor(FRAME);
  await page.evaluate((frame) => {
    const times = ((window as unknown as { times?: Map<Animation, number> }).times ??= new Map());
    for (const animation of document.getAnimations()) {
      const time = (times.get(animation) ?? 0) + frame;
      times.set(animation, time);
      animation.pause();
      const end = Number(animation.effect?.getComputedTiming().endTime);
      const fills = animation.effect?.getTiming().fill === 'forwards';
      if (time >= end && !fills) animation.finish();
      else animation.currentTime = Math.min(time, end);
    }
  }, FRAME);
}

async function film(
  name: string,
  page: Page,
  frames: number,
  act: (frame: number) => Promise<void>,
): Promise<void> {
  mkdirSync(`${folder ?? ''}/${name}`, { recursive: true });
  for (let frame = 0; frame < frames; frame++) {
    await act(frame);
    await step(page);
    const path = `${folder ?? ''}/${name}/${String(frame).padStart(3, '0')}.jpg`;
    await page.screenshot({ path, type: 'jpeg', quality: 88 });
  }
}

/** Holds or drops a JPG at a place on the page, as the browser would report it. */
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

/** Browsers don't film the pointer, so a dot stands in for it. A tap is a ring for a moment. */
async function mark(page: Page, x: number, y: number, isTap = false): Promise<void> {
  await page.evaluate(
    ([left, top, tap]) => {
      const dot = document.querySelector<HTMLElement>('#mark') ?? document.createElement('div');
      dot.id = 'mark';
      Object.assign(dot.style, {
        position: 'fixed',
        left: `${String(left)}px`,
        top: `${String(top)}px`,
        width: tap ? '44px' : '16px',
        height: tap ? '44px' : '16px',
        translate: '-50% -50%',
        borderRadius: '50%',
        background: tap ? 'rgb(16 35 27 / 0.25)' : '#10231b',
        border: '3px solid white',
        zIndex: '99',
        pointerEvents: 'none',
      });
      document.body.append(dot);
    },
    [x, y, isTap] as const,
  );
}

/** Converts a file for real, then films from the moment that it's done. */
async function filmResult(name: string, file: string, says: string): Promise<void> {
  const page = await open(1280, 860);
  await page.getByTestId('file-input').setInputFiles(file);
  for (let frame = 0; frame < 70; frame++) await step(page);
  await page.getByRole('button', { name: /^Convert 1 file/ }).evaluate((button) => {
    (button as HTMLButtonElement).click();
  });
  await page.getByText(says).first().waitFor();
  await page.getByTestId('pip-result').evaluate((pip) => {
    pip.scrollIntoView({ block: 'center' });
  });
  await film(name, page, 150, () => Promise.resolve());
}

await Promise.all([
  filmResult('success', 'src/engine/fixtures/scene.png', '1 of 1 converted'),
  filmResult('error', 'src/engine/fixtures/cmyk.jpg', '0 of 1 converted'),
  (async () => {
    const page = await open(1280, 860);
    // In from the left, across, and let go in the middle of the panel.
    await film('drop', page, 140, async (frame) => {
      if (frame < 60) {
        const t = frame / 60;
        const ease = t * t * (3 - 2 * t);
        await drag(page, 'dragover', 120 + 520 * ease, 250 + 440 * ease ** 1.4);
      } else if (frame === 60) await drag(page, 'drop', 640, 690);
    });
  })(),
  (async () => {
    const page = await open(360, 740, true);
    await film('pick', page, 80, async (frame) => {
      if (frame !== 4) return;
      const file = { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') };
      await page.getByTestId('file-input').setInputFiles(file);
    });
  })(),
  (async () => {
    const page = await open(1280, 860);
    // Around Pip, then still until the eyes go back to rest.
    await film('pointer', page, 420, async (frame) => {
      if (frame >= 200) return;
      const angle = -0.6 + (frame / 200) * Math.PI * 2;
      const [x, y] = [990 + 230 * Math.cos(angle), 330 + 210 * Math.sin(angle)];
      await page.mouse.move(x, y);
      await mark(page, x, y);
    });
  })(),
  (async () => {
    const page = await open(390, 844, true);
    const taps: Record<number, [number, number]> = { 10: [70, 180], 130: [330, 640] };
    await film('tap', page, 260, async (frame) => {
      const tap = taps[frame];
      if (tap !== undefined) {
        await page.touchscreen.tap(...tap);
        await mark(page, ...tap, true);
      } else if (taps[frame - 15] !== undefined) {
        await page.evaluate(() => {
          document.querySelector('#mark')?.remove();
        });
      }
    });
  })(),
]);
await browser.close();
await server.close();
