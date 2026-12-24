import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PHOTO = 'src/engine/fixtures/detailed.jpg';
const PDF = 'src/engine/fixtures/pdf/long.pdf';

/** Workers whose jobs get lost, as many as asked for. Then all is well again. */
async function loseJobs(page: Page, count: number): Promise<void> {
  await page.addInitScript((lost) => {
    let left = lost;
    Object.assign(window, { heal: () => (left = 0) });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its worker below
    const send = Worker.prototype.postMessage;
    const quiet = new WeakSet<Worker>();
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const [message] = args as [{ type?: string }];
      if (message.type !== 'prepare') {
        if (left > 0 && !quiet.has(this)) {
          left--;
          quiet.add(this);
        }
        if (quiet.has(this)) return;
      }
      Reflect.apply(send, this, args);
    };
  }, count);
}
const heal = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { heal: () => void }).heal();
  });

/** Until the thing is there, five seconds at a time, so that work in between really happens. */
async function waitThrough(page: Page, shown: () => Promise<boolean>): Promise<void> {
  await expect(async () => {
    if (!(await shown())) await page.clock.runFor(5000);
    expect(await shown()).toBe(true);
  }).toPass({ timeout: 40_000, intervals: [250] });
}

const add = (page: Page, path: string) => page.getByTestId('file-input').setInputFiles(path);
const ready = (page: Page) => expect(page.getByTestId('tools-ready')).toBeAttached();

test('a codec that the browser takes for cut short is fetched again', async ({ page }) => {
  // What WebKit does now and then to a file that is complete.
  await page.addInitScript(() => {
    WebAssembly.compileStreaming = () =>
      Promise.reject(new WebAssembly.CompileError('exceeds the module’s remaining size'));
  });
  await page.goto('/presets/cuet-ug-photo');
  await add(page, PHOTO);
  await page.getByRole('button', { name: 'Make the file' }).click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible();
});

test('a preset gets a new worker when the first one never answers', async ({ page }) => {
  await loseJobs(page, 1);
  await page.clock.install();
  await page.goto('/presets/cuet-ug-photo');
  await ready(page);
  await add(page, PHOTO);
  await expect(page.getByText('Opening your picture…')).toBeVisible();
  const make = page.getByRole('button', { name: 'Make the file' });
  await waitThrough(page, () => make.isVisible());
  await make.click();
  await expect(page.getByRole('region', { name: 'Result' })).toBeVisible();
});

test('a preset that gets no answer says so, and Try again goes on from there', async ({ page }) => {
  await loseJobs(page, 2);
  await page.clock.install();
  await page.goto('/presets/cuet-ug-photo');
  await ready(page);
  await add(page, PHOTO);
  const again = page.getByRole('button', { name: 'Try again' });
  await waitThrough(page, () => again.isVisible());
  await expect(page.getByRole('alert')).toContainText('isn’t answering');
  await expect(page.getByText('Opening your picture…')).toHaveCount(0);
  await again.click();
  await expect(page.getByRole('button', { name: 'Make the file' })).toBeVisible();
});

test('a PDF tool gets a new worker, and offers Try again if that fails too', async ({ page }) => {
  await loseJobs(page, 1);
  await page.clock.install();
  await page.goto('/compress');
  await add(page, PDF);
  await waitThrough(page, () => page.getByText(/\d+.pages?$/).isVisible());

  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only put back
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = () => undefined;
    Object.assign(window, { heal: () => (Worker.prototype.postMessage = postMessage) });
  });
  await add(page, PDF);
  const again = page.getByRole('button', { name: 'Try again' });
  await waitThrough(page, () => again.isVisible());
  await expect(page.getByRole('alert')).toContainText('isn’t answering');
  await heal(page);
  await again.click();
  await expect(page.getByText(/\d+.pages?$/)).toBeVisible();
});

test('the signature maker gets a new worker, and offers Try again if that fails too', async ({
  page,
  browserName,
}) => {
  test.skip(!(await canDraw(page)), 'This browser can’t draw off screen');
  await loseJobs(page, 2);
  await page.clock.install();
  await page.goto('/signature');
  await page.getByRole('button', { name: 'Upload' }).click();
  await page.getByLabel(/A photo or scan/).setInputFiles('src/engine/fixtures/signature.jpg');
  const again = page.getByRole('button', { name: 'Try again' });
  await waitThrough(page, () => again.isVisible());
  await again.click();
  await expect(page.getByTestId('signature-preview')).toBeVisible();
});

test('the converter gets a new worker when the first one never answers', async ({ page }) => {
  await loseJobs(page, 1);
  await page.clock.install();
  await page.goto('/');
  await add(page, PHOTO);
  await page.getByRole('button', { name: /^Convert 1 file/ }).click();
  await waitThrough(page, () => page.getByText('1 of 1 converted').isVisible());
});
