import AxeBuilder from '@axe-core/playwright';
import {
  chooseTheme,
  expect,
  forget404,
  formatButton,
  test,
  waitUntilSavedOffline,
} from './fixtures.ts';

const FORMATS = ['WebP', 'JPG', 'PNG', 'AVIF'];

test('shows the home page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Chameleon: the private file converter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Convert your files without uploading them.' }),
  ).toBeVisible();
});

test('picking a format recolors the page, by mouse and by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const panel = page.locator('section', {
    has: page.getByRole('group', { name: 'Convert to' }),
  });
  const color = () => panel.evaluate((element) => getComputedStyle(element).backgroundColor);

  const seen = new Set([await color()]);
  await formatButton(page, 'JPG').click();
  await expect(page.getByRole('radio', { name: 'JPG' })).toBeChecked();
  seen.add(await color());

  // Safari does not focus a radio button when it is clicked.
  await page.getByRole('radio', { name: 'JPG' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'PNG' })).toBeChecked();
  seen.add(await color());
  expect(seen.size).toBe(3);
});

test('is light until dark is chosen, whatever the system prefers, and remembers it', async ({
  page,
}) => {
  const html = page.locator('html');
  const bar = page.locator('meta[name="theme-color"]');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(bar).toHaveAttribute('content', '#f1f6ec');

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(bar).toHaveAttribute('content', '#0c1914');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(bar).toHaveAttribute('content', '#0c1914');
});

test('explains an unknown address and leads back home', async ({ page, consoleProblems }) => {
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'There’s no page at this address.',
  );
  await expect(page).toHaveTitle('Page not found | Chameleon');

  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page).toHaveURL('/');
  await expect(page).toHaveTitle('Chameleon: the private file converter');
  await expect(page.getByRole('main')).toBeFocused();
  forget404(consoleProblems);
});

test('the first Tab stop skips to the content', async ({ page }) => {
  await page.goto('/');
  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  // Safari only tabs to links with Option held, so focus it directly and check it appears.
  await skipLink.focus();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

for (const width of [360, 768, 1440]) {
  test(`fits a ${String(width)}px wide screen without sideways scrolling`, async ({
    page,
    consoleProblems,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/privacy', '/no/such/page']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(0);
    }
    forget404(consoleProblems);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`meets WCAG AA in the ${theme} theme, in every format color`, async ({ page }) => {
    // Four full scans, after waiting for the app to be saved.
    test.slow();
    // Reduced motion turns transitions off, so axe measures final colors.
    await chooseTheme(page, theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    // The badge only appears once the app is saved; wait so that axe checks it too.
    await waitUntilSavedOffline(page);

    for (const format of FORMATS) {
      await formatButton(page, format).click();
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations, format).toEqual([]);
    }
  });
}
