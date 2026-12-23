import AxeBuilder from '@axe-core/playwright';
import { FAQ } from '../src/app/home/faq.ts';
import { CATEGORIES, TOOLS } from '../src/app/tools.ts';
import { chooseTheme, expect, splitUnits, test, waitUntilSavedOffline } from './fixtures.ts';

const SITE = 'https://chameleon.sharajrsudp.workers.dev';

test('lists every tool by category, and a card opens its tool at the top', async ({ page }) => {
  await page.goto('/');
  const grid = page.getByRole('region', { name: 'More than pictures' });
  await expect(grid.getByRole('link')).toHaveCount(TOOLS.length);
  await expect(grid.getByRole('heading', { level: 3 })).toHaveText([...CATEGORIES]);
  await expect(grid.getByText('Private, on your device')).toHaveCount(TOOLS.length);

  await grid.getByRole('link', { name: /^Hidden details cleaner/ }).click();
  await expect(page).toHaveURL('/metadata');
  await expect(page).toHaveTitle(/\| Chameleon$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();

  await page.getByRole('link', { name: 'Chameleon', exact: true }).click();
  await expect(page).toHaveTitle('Chameleon: the private file converter');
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
  test(`the whole home page fits ${String(width)}px and meets WCAG AA`, async ({ page }) => {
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
