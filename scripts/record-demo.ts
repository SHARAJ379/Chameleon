/**
 * Films the demo for the README, on the live site and in real time. docs/DEMO.md has the details.
 *
 *   node scripts/record-demo.ts <photo.jpg> <empty folder> [address]
 *
 * Writes the frames and a list for ffmpeg. The pointer and the photo it carries are drawn on top,
 * because a browser without a window has neither. Everything else is the site itself.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { SITE_URL } from '../src/app/site.ts';

const [photo, folder, url = SITE_URL] = process.argv.slice(2);
if (photo === undefined || folder === undefined) throw new Error('Say which photo and folder');
mkdirSync(folder, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const uploads: string[] = [];
page.on('request', (request) => {
  if (request.method() !== 'GET' && request.url().startsWith('http')) uploads.push(request.url());
});
await page.goto(url);
await page.getByText('Works offline', { exact: true }).first().waitFor();
// The cloud that drifts by once has to be gone, so that the photo is all that Pip catches here.
await page.locator('.pip-cloud[data-state="gone"]').waitFor({ state: 'attached' });
await page.waitForTimeout(1500);

/** The photo as a file in the page, and the pointer that carries it. */
async function prepare(on: Page, path: string): Promise<void> {
  const base64 = readFileSync(path).toString('base64');
  await on.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const file = new File([bytes], 'garden.jpg', { type: 'image/jpeg' });
    const small = await createImageBitmap(file, { resizeWidth: 192, resizeQuality: 'high' });
    const picture = document.createElement('canvas');
    picture.width = small.width;
    picture.height = small.height;
    picture.getContext('2d')?.drawImage(small, 0, 0);
    const pointer = document.createElement('div');
    pointer.setAttribute('aria-hidden', 'true');
    pointer.innerHTML =
      '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M2 2v22l5.500-5 4 9 4-1.800-4-8.700h7.500z" fill="#111" stroke="#fff" stroke-width="2"/></svg>';
    pointer.prepend(picture);
    pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;pointer-events:none';
    picture.style.cssText =
      'position:absolute;left:12px;top:14px;width:96px;border-radius:6px;opacity:.9;box-shadow:0 4px 14px #0006';
    pointer.style.transform = 'translate(1010px, 710px)';
    document.body.append(pointer);
    Object.assign(window, { demo: { file, pointer, picture } });
  }, base64);
}

interface Demo {
  demo: { file: File; pointer: HTMLElement; picture: HTMLElement };
}

let at = { x: 1010, y: 710 };
/** Moves the pointer smoothly. While it carries the photo, the page hears about it as from a user. */
async function glide(x: number, y: number, ms: number, carrying: boolean): Promise<void> {
  await page.evaluate(
    async ([from, to, time, holds]) => {
      const { file, pointer } = (window as unknown as Demo).demo;
      const start = performance.now();
      for (let part = 0; part < 1;) {
        const now = await new Promise<number>((done) => requestAnimationFrame(done));
        part = Math.min(1, Math.max(0, (now - start) / time));
        const eased = part * part * (3 - 2 * part);
        const clientX = from.x + (to.x - from.x) * eased;
        const clientY = from.y + (to.y - from.y) * eased;
        pointer.style.transform = `translate(${String(clientX)}px, ${String(clientY)}px)`;
        if (!holds) continue;
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        const init = { bubbles: true, cancelable: true, clientX, clientY, dataTransfer };
        const target = document.elementFromPoint(clientX, clientY) ?? document.body;
        target.dispatchEvent(new DragEvent('dragover', init));
      }
    },
    [at, { x, y }, ms, carrying] as const,
  );
  at = { x, y };
  if (!carrying) await page.mouse.move(x, y);
}

async function drop(): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const { file, picture } = (window as unknown as Demo).demo;
    picture.remove();
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer };
    document.elementFromPoint(x, y)?.dispatchEvent(new DragEvent('drop', init));
  }, at);
}

/** Scrolls so that the middle of something is `share` of the way down the window. */
async function scrollTo(selector: string, share: number): Promise<void> {
  await page.evaluate(
    async ([query, part]) => {
      const box = document.querySelector(query)?.getBoundingClientRect();
      if (box === undefined) throw new Error(`Nothing matches ${query}`);
      const by = box.top + box.height / 2 - innerHeight * part;
      const [from, start] = [scrollY, performance.now()];
      for (let done = 0; done < 1;) {
        const now = await new Promise<number>((next) => requestAnimationFrame(next));
        done = Math.min(1, Math.max(0, (now - start) / 900));
        window.scrollTo({ top: from + by * done * done * (3 - 2 * done), behavior: 'instant' });
      }
    },
    [selector, share] as const,
  );
}

await prepare(page, photo);
const frames: { name: string; time: number }[] = [];
const devtools = await page.context().newCDPSession(page);
devtools.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const name = `${String(frames.length).padStart(4, '0')}.png`;
  writeFileSync(`${folder}/${name}`, Buffer.from(data, 'base64'));
  frames.push({ name, time: metadata.timestamp ?? 0 });
  void devtools.send('Page.screencastFrameAck', { sessionId });
});
await devtools.send('Page.startScreencast', { format: 'png' });
// The top of the page first, then down to the drop box.
await page.waitForTimeout(1800);
await scrollTo('.drop-panel', 0.62);
await page.waitForTimeout(500);

const panel = await page.locator('.drop-panel').boundingBox();
if (panel === null) throw new Error('There is no drop panel');
await glide(panel.x + panel.width * 0.75, panel.y + panel.height * 0.8, 900, true);
await glide(panel.x + panel.width * 0.4, panel.y + panel.height * 0.55, 1100, true);
await page.waitForTimeout(350);
await drop();
await page.waitForTimeout(1900);

const button = page.getByRole('button', { name: /^Convert 1 file/ });
await button.evaluate((element) => {
  element.id = 'demo-convert';
});
await scrollTo('#demo-convert', 0.6);
const box = await button.boundingBox();
if (box === null) throw new Error('There is no Convert button');
await glide(box.x + box.width / 2, box.y + box.height / 2, 700, false);
await page.waitForTimeout(250);
await button.click();
await page.getByText('1 of 1 converted').waitFor();
await page.waitForTimeout(400);
await page
  .getByRole('link', { name: /^Download/ })
  .first()
  .evaluate((element) => {
    element.id = 'demo-result';
  });
// The result and "0 bytes uploaded", on one screen, and nothing cut off below them.
await scrollTo('#demo-result', 0.6);
await glide(880, 660, 500, false);
await page.waitForTimeout(3200);
await devtools.send('Page.stopScreencast');

const text = await page.locator('main').innerText();
console.log(
  text
    .split('\n')
    .filter((line) => /[KM]B|bytes|smaller|requests/.test(line))
    .join('\n'),
);
if (uploads.length > 0) throw new Error(`Something was sent: ${uploads.join(' ')}`);
const list = frames.map(({ name, time }, index) => {
  const next = frames[index + 1]?.time ?? time + 1;
  return `file '${name}'\nduration ${(next - time).toFixed(4)}`;
});
writeFileSync(`${folder}/frames.txt`, `${list.join('\n')}\nfile '${frames.at(-1)?.name ?? ''}'\n`);
console.log(`${String(frames.length)} frames, nothing sent`);
await browser.close();
