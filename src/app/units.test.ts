import { expect, test } from 'vitest';
import { formatBytes, formatDimensions, unbroken } from './units.ts';

test('writes sizes the way form portals count them, and on one line', () => {
  expect([999, 50_000, 999_600, 2_450_000].map(formatBytes)).toEqual([
    '999\u00a0B',
    '50\u00a0KB',
    '1.0\u00a0MB',
    '2.5\u00a0MB',
  ]);
  expect(formatDimensions(4000, 3000)).toBe('4000\u00a0×\u00a03000');
});

test('keeps units, dimensions and ranges together, and leaves other spaces alone', () => {
  // Shown with _ for a space that doesn't break, and + for the joiner after a dash.
  const seen = (text: string) => unbroken(text).replaceAll('\u00a0', '_').replaceAll('\u2060', '+');
  for (const [text, wanted] of [
    ['At 140×60 pixels, the smallest is 12.3 KB.', 'At 140×60_pixels, the smallest is 12.3_KB.'],
    ['up to 100 MB and 50 million pixels each', 'up to 100_MB and 50_million_pixels each'],
    ['350–500×350–500 pixels, 10–200 KB', '350–+500×350–+500_pixels, 10–+200_KB'],
    ['about 6.0 × 2.0 cm in one place', 'about 6.0_×_2.0_cm in one place'],
    ['“350 - 500 pixels”', '“350_-+_500_pixels”'],
    ['80–85% of the picture', '80–+85% of the picture'],
    ['at least 10,240 bytes', 'at least 10,240_bytes'],
    ['1 page, then 2, 3 pages', '1_page, then 2, 3_pages'],
    ['In 2 minutes, 7 files', 'In 2 minutes, 7 files'],
    ['Checked 2026-07-14', 'Checked 2026-07-14'],
  ] as const) {
    expect(seen(text)).toBe(wanted);
  }
});
