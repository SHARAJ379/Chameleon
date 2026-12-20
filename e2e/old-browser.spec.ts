import { expect, test } from './fixtures.ts';

test('a browser without WebP output is told so, and offered JPG', async ({ page }) => {
  await page.addInitScript(() => {
    WebAssembly.validate = () => false;
  });
  await page.goto('/');
  await expect(page.getByText('This browser is too old to save WebP.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'WebP' })).toBeDisabled();
  await expect(page.getByRole('radio', { name: 'JPG' })).toBeChecked();
});
