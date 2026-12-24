import { preview } from 'vite';
import { expect, formatButton, test, waitUntilSavedOffline } from './fixtures.ts';

test('never contacts another server', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) outside.push(request.url());
  });
  await page.goto('/');
  await waitUntilSavedOffline(page);
  await formatButton(page, 'AVIF').click();
  await page.getByRole('button', { name: /Switch to/ }).click();
  expect(outside).toEqual([]);
});

test('the security policy stops any attempt to send data elsewhere', async ({
  page,
  consoleProblems,
}) => {
  await page.goto('/');
  const blockedBy = await page.evaluate(async () => {
    const violation = new Promise<string>((resolve) => {
      document.addEventListener('securitypolicyviolation', (event) => {
        resolve(event.effectiveDirective);
      });
    });
    await fetch('https://example.com/', { method: 'POST', body: 'a file' }).catch(() => null);
    return violation;
  });
  expect(blockedBy).toBe('connect-src');

  // The browser reports the block in the console. That is the only message allowed here.
  // Firefox writes it a moment after the event.
  await expect.poll(() => consoleProblems.length).toBeGreaterThan(0);
  expect(consoleProblems.filter((text) => !text.includes('example.com'))).toEqual([]);
  consoleProblems.length = 0;
});

test('works with the server switched off after one visit', async ({ page, consoleProblems }) => {
  // A private server, so stopping it can't disturb tests that run at the same time.
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' });
  const url = server.resolvedUrls?.local[0] ?? '';
  try {
    await page.goto(url);
    await waitUntilSavedOffline(page);
  } finally {
    await server.close();
  }
  await expect(fetch(url)).rejects.toThrow();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitUntilSavedOffline(page);

  await page.goto(`${url}no/such/page`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'There’s no page at this address.',
  );

  expect(consoleProblems).toEqual([]);
  await page.goto(`${url}THIRD_PARTY_LICENSES.txt`);
  await expect(page.getByText('Chameleon includes code and fonts')).toBeVisible();
  // WebKit shows text files with an inline style of its own, which the policy blocks. Harmless.
  consoleProblems.length = 0;
});
