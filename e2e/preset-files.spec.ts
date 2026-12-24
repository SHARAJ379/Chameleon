import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import type { Page } from '@playwright/test';
import type { Preset } from '../src/presets/types.ts';
import { expect, splitUnits, test, tightIcons } from './fixtures.ts';

/** Read from the folder, so that a new preset is followed too. */
const PRESETS = readdirSync('src/presets')
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(`src/presets/${name}`, 'utf8')) as Preset);

/** What a person would have for each kind of document. */
const PICTURES: Record<Preset['document'], string> = {
  photo: 'detailed.jpg',
  signature: 'signature.jpg',
  thumbprint: 'detailed.jpg',
  certificate: 'detailed.jpg',
  'id-proof': 'detailed.jpg',
  any: 'scene.heic',
};

/** Read by the browser, so that the app doesn't check its own work. */
function sizeOf(page: Page, jpg: Buffer): Promise<{ width: number; height: number }> {
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const { width, height } = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    return { width, height };
  }, jpg.toString('base64'));
}

/** Whether the source has a rule for this at all. */
function given(preset: Preset, rule: string): boolean {
  if (rule === 'Format') return preset.formatUnstated !== true;
  if (rule === 'Dimensions') return preset.pixels !== undefined;
  if (rule === 'File size') return preset.sizeKB !== undefined;
  if (rule === 'Color') return preset.color === 'colour';
  return true;
}

for (const preset of PRESETS) {
  test(`${preset.name}: from the list to a downloaded file that keeps the rules`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/presets');
    await page.getByRole('link', { name: preset.name, exact: true }).click();
    await page
      .getByTestId('file-input')
      .setInputFiles(`src/engine/fixtures/${PICTURES[preset.document]}`);

    // Presets that take a PDF start on their own. The others let the person place the crop first.
    const takesPdf = preset.formats.includes('pdf');
    if (!takesPdf) await page.getByRole('button', { name: 'Make the file' }).click();

    // 140×60 pixels are too few for a signature of 10 KB, so more are offered, and only on request.
    const offered = preset.id === 'ibps-signature';
    if (offered) {
      await expect(page.getByRole('alert')).toContainText('can’t reach 10 KB');
      await page.getByRole('checkbox', { name: /I understand/ }).check();
      await page.getByRole('button', { name: /^Use \d+×\d+ pixels instead$/ }).click();
    }

    const result = page.getByRole('region', { name: 'Result' });
    await expect(result.getByRole('status')).toHaveText(
      offered ? 'Dimensions differ from the preset' : 'Meets the checked requirements',
    );
    const checks = result.getByRole('list', { name: 'Checklist' }).getByRole('listitem');
    const rules = ['Format', 'Dimensions', 'File size', 'Color'];
    if (preset.dpi !== undefined) rules.push('DPI');
    if (preset.fileName !== undefined) rules.push('File name');
    await expect(checks).toHaveText(
      rules.map((rule) =>
        offered && rule === 'Dimensions'
          ? new RegExp(`^${rule}: Differs from preferred\\.`)
          : new RegExp(`^${rule}: ${given(preset, rule) ? 'Pass' : 'No rule given'}\\.`),
      ),
    );
    // A tick is only for a rule that was given and checked, also for a screen reader.
    const spoken = await result.getByRole('list', { name: 'Checklist' }).ariaSnapshot();
    expect(spoken.match(/Pass/g) ?? []).toHaveLength(
      rules.filter((rule) => given(preset, rule) && !(offered && rule === 'Dimensions')).length,
    );
    for (const item of await checks.all()) {
      const passed = (await item.textContent())?.includes(': Pass.') ?? false;
      await expect(item.locator('.lucide-circle-check')).toHaveCount(passed ? 1 : 0);
    }

    // It all fits a small phone, with what belongs together on one line.
    expect(await splitUnits(page)).toEqual([]);
    expect(await tightIcons(page)).toEqual([]);

    const isPdf = preset.formats[0] === 'pdf' && preset.document === 'certificate';
    const name = `${preset.fileName ?? preset.id}.${isPdf ? 'pdf' : 'jpg'}`;
    const link = result.getByRole('link', {
      name: `${offered ? 'Download anyway' : 'Download'} ${name}`,
      exact: true,
    });
    const [button, card] = [await link.boundingBox(), await result.boundingBox()];
    if (button === null || card === null) throw new Error('no button or no card');
    expect(button.x + button.width).toBeLessThan(card.x + card.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    const started = page.waitForEvent('download');
    await link.click();
    const file = await started;
    expect(file.suggestedFilename()).toBe(name);

    // The file itself against the rules. Nobody says whether a KB is 1000 or 1024 bytes, so it has
    // to be right for both.
    const bytes = await readFile(await file.path());
    const { sizeKB, pixels, dpi } = preset;
    expect(bytes.length).toBeGreaterThanOrEqual((sizeKB?.min ?? 0) * 1024);
    expect(bytes.length).toBeLessThanOrEqual((sizeKB?.max ?? Infinity) * 1000);
    if (isPdf) {
      expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
      return;
    }
    const { width, height } = await sizeOf(page, bytes);
    if (pixels !== undefined && !offered) {
      expect(width).toBeGreaterThanOrEqual(pixels.minWidth);
      expect(width).toBeLessThanOrEqual(pixels.maxWidth);
      expect(height).toBeGreaterThanOrEqual(pixels.minHeight);
      expect(height).toBeLessThanOrEqual(pixels.maxHeight);
    }
    if (dpi !== undefined) {
      // In the header of a JPG: 1 for dots per inch, then the number of them.
      expect([bytes.readUInt8(13), bytes.readUInt16BE(14)]).toEqual([1, dpi.value]);
    }
  });
}
