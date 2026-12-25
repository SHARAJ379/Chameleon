import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { FAQ } from '../src/app/home/faq.ts';
import { CATEGORIES, TOOLS } from '../src/app/tools.ts';
import { chooseTheme, expect, splitUnits, test, waitUntilSavedOffline } from './fixtures.ts';
import { faintText, pieces, wordsOnDrawings } from './pixels.ts';

const SITE = 'https://chameleon.sharajrsudp.workers.dev';

test('lists every tool by category, and a tile opens its tool at the top', async ({ page }) => {
  await page.goto('/');
  const grid = page.getByRole('region', { name: `${String(TOOLS.length)} tools. No uploads.` });
  await expect(grid.getByRole('link')).toHaveCount(TOOLS.length);
  await expect(grid.getByRole('heading', { level: 3 })).toHaveText([...CATEGORIES]);
  await expect(grid.getByText('Private, on your device')).toHaveCount(1);

  await grid.getByRole('link', { name: /^Hidden details cleaner/ }).click();
  await expect(page).toHaveURL('/metadata');
  await expect(page).toHaveTitle(/\| Chameleon$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();

  await page.getByRole('link', { name: 'Chameleon', exact: true }).click();
  await expect(page).toHaveTitle('Chameleon: the private file converter');
});

test('every exam on show has its year or cycle beside it', async ({ page }) => {
  await page.goto('/');
  const exams = page.getByRole('region', { name: 'The size the exam asks for' });
  await expect(exams.getByText('Always confirm with the official notification.')).toBeVisible();
  const names = await exams.locator('.exam-names li').allTextContents();
  expect(names.length).toBeGreaterThan(5);
  for (const name of names) expect(name).toMatch(/ (20\d\d|CRP \S+)$/);
});

test('the sizes on the home page are those of the demo in the README', async ({ page }) => {
  const demo = /A (\S+ MB) photo is dropped .* becomes a (\S+ KB) WebP/;
  const [, before = '', after = ''] = demo.exec(readFileSync('README.md', 'utf8')) ?? [];
  await page.goto('/');
  const story = page.getByRole('region', { name: 'How it works' });
  await expect(story).toContainText(`a ${before} photo goes in, and a ${after} one comes out.`);
  await expect(story.getByText(before, { exact: true })).toHaveCount(1);
  await expect(story.getByText(after, { exact: true })).toHaveCount(1);
});

test('the home page stays short on a phone, with the offline badge at the top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await expect(page.getByRole('heading', { name: 'Questions' })).toBeAttached();
  // Eleven screens. If a new part needs more, make room for it somewhere else first.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(8140);
  const badge = await page.getByText('Works offline', { exact: true }).boundingBox();
  const drop = await page.getByRole('heading', { name: 'Drop pictures here.' }).boundingBox();
  expect(badge?.y).toBeLessThan(drop?.y ?? 0);
});

test('at every width, no words are on a drawing and nothing sticks out', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Questions' })).toBeAttached();
  for (const width of [
    320, 360, 390, 480, 639, 640, 768, 900, 1023, 1024, 1152, 1279, 1280, 1440, 1920,
  ]) {
    // Tall enough for the whole page, so that the browser can say what is in every place.
    await page.setViewportSize({ width, height: 9500 });
    expect(await wordsOnDrawings(page), `${String(width)}px`).toEqual([]);
    const wider = await page.evaluate(() =>
      [document.documentElement, document.body].map((one) => one.scrollWidth - window.innerWidth),
    );
    expect(wider, `${String(width)}px`).toEqual([0, 0]);
  }
});

test('camouflage never makes Pip look broken into pieces', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'The drawing is the same in every browser');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['light', 'dark'] as const) {
    await chooseTheme(page, theme);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Questions' })).toBeAttached();
    // Only Pip, on the plain color of the section.
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '.trunk, .limb, .long-limb, .photo-card, .tongue, .exam-example, .grounds :is(h2, h3, p, a) { visibility: hidden }',
      );
      document.adoptedStyleSheets = [sheet];
    });
    const drawings = page
      .locator('.perched > svg:not(.tongue), .nap > svg')
      .filter({ visible: true });
    await expect(drawings).toHaveCount(8);
    for (const drawing of await drawings.all()) expect(await pieces(drawing), theme).toBe(1);
  }
});

test('the questions open by keyboard', async ({ page }) => {
  await page.goto('/');
  const faq = page.getByRole('region', { name: 'Questions' });
  await expect(faq.locator('details')).toHaveCount(FAQ.length);
  const last = faq.locator('details').last();
  await last.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(last.getByRole('link')).toHaveAttribute(
    'href',
    'https://github.com/SHARAJ379/Chameleon',
  );
  await expect(last.getByRole('link')).toBeVisible();
});

for (const width of [360, 768, 1440]) {
  test(`the whole home page fits ${String(width)}px and meets WCAG AA`, async ({
    page,
    browserName,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark'] as const) {
      await chooseTheme(page, theme);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      const table = page.getByRole('table', { name: 'Why not just upload it?' });
      await expect(table).toBeVisible();
      // Open every answer, so that they are checked too.
      await page.locator('details').evaluateAll((all) => {
        for (const one of all) (one as HTMLDetailsElement).open = true;
      });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
      const spill = await table
        .locator('th, td')
        .evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).length);
      expect(spill, 'table cells with text wider than the cell').toBe(0);
      expect(await splitUnits(page)).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations, theme).toEqual([]);
      if (browserName === 'chromium') expect(await faintText(page), theme).toEqual([]);
    }
  });

  test(`nothing on the home page shifts while it loads at ${String(width)}px`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium reports layout shifts');
    await page.setViewportSize({ width, height: 900 });
    // Late enough that the first part is on screen before the rest arrives.
    await page.route(/assets\/more-/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Open source' })).toBeAttached();
    await waitUntilSavedOffline(page);
    const shift = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          new PerformanceObserver((list) => {
            const entries = list.getEntries() as (PerformanceEntry & { value: number })[];
            resolve(entries.reduce((sum, { value }) => sum + value, 0));
          }).observe({ type: 'layout-shift', buffered: true });
          // No entries at all means that nothing moved.
          setTimeout(() => {
            resolve(0);
          }, 500);
        }),
    );
    console.log(`Layout shift at ${String(width)}px: ${shift.toFixed(4)}`);
    expect(shift).toBeLessThan(0.01);
  });
}

test('each address has its own tags without running any script', async ({ request }) => {
  const home = await (await request.get('/')).text();
  expect(home).toContain(`<link rel="canonical" href="${SITE}/" />`);
  const block = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(home)?.[1] ?? '';
  const data = JSON.parse(block) as { '@graph': { '@type': string }[] };
  expect(data['@graph'].map((one) => one['@type'])).toEqual(['WebApplication', 'FAQPage']);

  for (const path of ['privacy', 'merge', 'presets', 'presets/neet-ug-photo']) {
    const html = await (await request.get(`/${path}`)).text();
    expect(html).toContain(`<link rel="canonical" href="${SITE}/${path}" />`);
    expect(html).toContain(`<meta property="og:url" content="${SITE}/${path}" />`);
    expect(html).not.toContain('FAQPage');
  }

  const image = await request.get('/social-preview.png');
  expect(image.headers()['content-type']).toBe('image/png');
  expect(await (await request.get('/robots.txt')).text()).toContain(`${SITE}/sitemap.xml`);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${SITE}/privacy</loc>`);
});

test('the privacy page matches what the browser holds', async ({ page, context }) => {
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
  await expect(page).toHaveTitle('Privacy | Chameleon');
  await page.getByRole('button', { name: /Switch to/ }).click();

  const saved = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map(({ name }) => name),
  }));
  expect(saved.local).toEqual(['theme']);
  expect(saved.session).toEqual([]);
  // Workbox may keep its own list of cached files, never anything of the user's.
  expect(saved.databases.filter((name) => !name?.startsWith('workbox'))).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});
