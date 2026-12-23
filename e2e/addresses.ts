import type { APIRequestContext, Page } from '@playwright/test';
import { pages } from '../build/seo.ts';
import { expect, splitUnits } from './fixtures.ts';

/** Every address with a page: each tool, each preset, privacy and home. */
export const ADDRESSES = pages('src/presets').map(({ path }) => `/${path}`);

/** Opens each address as a link from elsewhere would, with a trailing slash too, and refreshes it. */
export async function checkAddresses(page: Page, addresses: readonly string[]): Promise<void> {
  const heading = page.getByRole('heading', { level: 1 });
  const isShown = async (address: string, what: string) => {
    await expect(heading, `${address} ${what}`).toBeVisible();
    await expect(heading, `${address} ${what}`).not.toHaveText(/no page at this address/);
    expect(new URL(page.url()).pathname, `${address} ${what}`).toBe(address);
    // Leaving sooner would cut off what the page is still fetching, which browsers report as errors.
    await page.waitForLoadState('networkidle');
  };
  for (const address of addresses) {
    expect((await page.goto(address))?.status(), address).toBe(200);
    await isShown(address, 'opened');
    expect(await splitUnits(page), address).toEqual([]);
    // 304 means that the page the browser has is still the current one.
    expect([200, 304], address).toContain((await page.reload())?.status());
    await isShown(address, 'refreshed');
    if (address === '/') continue;
    expect([200, 304], `${address}/`).toContain((await page.goto(`${address}/`))?.status());
    await isShown(address, 'with a slash');
  }
}

/** Missing pages and files are real 404s, and nothing may keep one for long. */
export async function checkMissing(request: APIRequestContext): Promise<void> {
  for (const path of ['/no/such/page', '/presets/nope', '/assets/index-missing.js']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).toContain('There’s no page at this address.');
    const caching = response.headers()['cache-control'] ?? '';
    expect(caching, path).not.toContain('immutable');
    const age = /max-age=(\d+)/.exec(caching)?.[1] ?? '0';
    expect(Number(age), path).toBe(0);
  }
}

/** Splits the addresses, so that the parts can be tested at the same time. */
export const PARTS = [0, 1, 2, 3].map((part) => ADDRESSES.filter((_, index) => index % 4 === part));
