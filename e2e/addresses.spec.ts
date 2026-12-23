import { checkAddresses, checkMissing, PARTS } from './addresses.ts';
import { expect, forget404, test } from './fixtures.ts';

// Without the offline copy, which would answer in place of the server.
test.use({ serviceWorkers: 'block' });

for (const [index, addresses] of PARTS.entries()) {
  test(`every address opens directly, on refresh and with a slash, part ${String(index + 1)}`, async ({
    page,
  }) => {
    test.slow();
    await checkAddresses(page, addresses);
  });
}

test('missing pages and files are real 404s that aren’t cached', async ({ request }) => {
  await checkMissing(request);
});

test('the 404 page is friendly, also without scripts', async ({
  browser,
  page,
  baseURL,
  consoleProblems,
}) => {
  expect((await page.goto('/no/such/page'))?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toBeVisible();

  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(`${baseURL ?? ''}/no/such/page`);
  await expect(plain.getByRole('link', { name: 'Go to the home page' })).toBeVisible();
  await context.close();
  forget404(consoleProblems);
});
