import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { chooseTheme, expect, test } from './fixtures.ts';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/BP1A.250305.019; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';

const APPS = {
  'LinkedIn on iPhone': `${IPHONE} Mobile/15E148 [LinkedInApp]/9.31.1`,
  'LinkedIn on Android': `${ANDROID} [LinkedInApp]/4.1.1050`,
  'Instagram on iPhone': `${IPHONE} Mobile/22F76 Instagram 385.0.0.30.76 (iPhone15,2; iOS 18_5)`,
  'Instagram on Android': `${ANDROID} Instagram 385.0.0.47.77 Android`,
  'WhatsApp on iPhone': `${IPHONE} Mobile/15E148 WhatsApp/2.25.20`,
  'WhatsApp on Android': ANDROID,
};

test.use({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block' });

const note = (page: Page) => page.getByRole('complementary', { name: 'Downloads in this browser' });
const share = (page: Page) => page.getByRole('button', { name: /^Share / });

/** A phone's share menu, which notes what it is given. */
const canShare = (page: Page) =>
  page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.assign(Navigator.prototype, {
      canShare: ({ files }: ShareData) => files?.every(({ type }) => /^image|pdf/.test(type)),
      share: ({ files = [] }: ShareData) => {
        shared.push(...files.map(({ name, type, size }) => `${name} ${type} ${String(size > 0)}`));
        return Promise.resolve();
      },
    });
  });

async function convert(page: Page): Promise<void> {
  await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/scene.png');
  await page.getByRole('button', { name: /^Convert 1 file to/ }).click();
  await expect(page.getByRole('link', { name: 'Download' })).toBeVisible();
}

for (const [name, userAgent] of Object.entries(APPS)) {
  test.describe(name, () => {
    test.use({ userAgent });

    test('shows the message until it is closed, and offers Share', async ({ page, baseURL }) => {
      const outside: string[] = [];
      page.on('request', (request) => {
        const url = request.url();
        if (!url.startsWith('blob:') && !url.startsWith(baseURL ?? '')) outside.push(url);
      });
      await canShare(page);
      await page.goto('/');
      await expect(note(page)).toBeInViewport({ ratio: 1 });
      await expect(note(page)).toContainText(
        'Can’t download here? Open this page in Chrome or Safari.',
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

      await convert(page);
      await share(page).click();
      const shared = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared);
      await expect.poll(shared).toEqual([expect.stringMatching(/^scene\.\w+ image\/\w+ true$/)]);

      await note(page).getByRole('button', { name: 'Close this message' }).click();
      await expect(note(page)).toHaveCount(0);
      // It stays away on other pages.
      await page.getByRole('link', { name: 'Privacy' }).first().click();
      await expect(page).toHaveURL('/privacy');
      await expect(note(page)).toHaveCount(0);
      expect(outside).toEqual([]);
    });
  });
}

test.describe('in an app', () => {
  test.use({ userAgent: APPS['LinkedIn on Android'] });

  test('Copy link copies the page, without what the app added', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: (text: string) => {
            document.documentElement.dataset['copied'] = text;
            return Promise.resolve();
          },
        },
      });
    });
    await page.goto('/compress?trk=feed');
    await note(page).getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-copied', /^http[^?]+\/compress$/);
    await expect(page.getByText('Link copied')).toBeAttached();
  });

  test('without the clipboard, the address is there to type', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      Object.assign(document, { execCommand: () => false });
    });
    await page.goto('/compress');
    await note(page).getByRole('button', { name: 'Copy link' }).click();
    await expect(note(page).getByRole('alert')).toContainText('/compress');
  });

  test('PDFs, presets and signatures have Share where they have Download', async ({ page }) => {
    await canShare(page);
    await page.goto('/compress');
    await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/pdf/photo.pdf');
    await page.getByRole('button', { name: 'Compress', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Share photo-compressed.pdf' })).toBeVisible();

    await page.goto('/passport');
    await page.getByTestId('file-input').setInputFiles('src/engine/fixtures/detailed.jpg');
    await page.getByRole('button', { name: 'Make the sheet' }).click();
    await expect(share(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });

  test('says so if sharing fails, but not if the menu is closed', async ({ page }) => {
    await canShare(page);
    await page.addInitScript(() => {
      const errors = ['AbortError', 'NotAllowedError'];
      Navigator.prototype.share = () => Promise.reject(new DOMException('', errors.shift()));
    });
    await page.goto('/');
    await convert(page);
    const problem = page.getByRole('alert').filter({ hasText: 'couldn’t share' });
    await share(page).click();
    await expect(share(page)).toBeEnabled();
    await expect(problem).toHaveCount(0);
    await share(page).click();
    await expect(problem).toBeVisible();
  });

  test('there is no Share if the browser can’t share files', async ({ page }) => {
    await page.addInitScript(() => {
      Object.assign(Navigator.prototype, { canShare: () => false });
    });
    await page.goto('/');
    await convert(page);
    await expect(share(page)).toHaveCount(0);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`the message fits 320px and meets WCAG AA, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await chooseTheme(page, theme);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/compress');
      await expect(note(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations).toEqual([]);
    });
  }
});

test('an ordinary browser shows neither the message nor Share', async ({ page }) => {
  await canShare(page);
  await page.goto('/');
  await convert(page);
  await expect(note(page)).toHaveCount(0);
  await expect(share(page)).toHaveCount(0);
});
