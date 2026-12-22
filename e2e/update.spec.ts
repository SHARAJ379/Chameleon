import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { preview } from 'vite';
import { expect, test, waitUntilSavedOffline } from './fixtures.ts';

test('offers a new version, and switches only when asked', async ({ page }, testInfo) => {
  const outDir = testInfo.outputPath('site');
  await cp('dist', outDir, { recursive: true });
  const server = await preview({
    build: { outDir },
    preview: { port: 0, host: 'localhost' },
    logLevel: 'silent',
  });
  try {
    await page.goto(server.resolvedUrls?.local[0] ?? '');
    await waitUntilSavedOffline(page);

    // Publish a version with a mark on it. The revision is how the service worker spots changes.
    await edit(join(outDir, 'index.html'), /<html /, '<html data-version="2" ');
    await edit(join(outDir, 'sw.js'), /(url:"index\.html",revision:")[^"]+/, '$1version-2');

    await page.reload();
    await expect(page.getByText('A new version is ready.')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-version', '2');

    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-version', '2');
    await expect(page.getByText('A new version is ready.')).toBeHidden();
  } finally {
    await server.close();
  }
});

async function edit(file: string, pattern: RegExp, replacement: string): Promise<void> {
  const before = await readFile(file, 'utf8');
  const after = before.replace(pattern, replacement);
  expect(after, `${file} should change`).not.toBe(before);
  await writeFile(file, after);
}
