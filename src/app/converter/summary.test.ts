import { expect, test } from 'vitest';
import type { ImageOptions } from '@/engine/types.ts';
import { summaryOf } from './summary.ts';

const DEFAULTS: ImageOptions = {
  format: 'jpg',
  quality: 80,
  targetBytes: null,
  allowShrink: true,
  sizing: 'free',
  resize: { mode: 'none' },
  color: 'original',
  brightness: 0,
  contrast: 0,
  keepMetadata: false,
};
/** With plain spaces, so that the expected texts are easy to read. */
const summary = (change: Partial<ImageOptions> = {}) =>
  summaryOf({ ...DEFAULTS, ...change }).replaceAll('\u00a0', ' ');
const pixels = (width: number | null, height: number | null, stretch = false) =>
  ({ resize: { mode: 'pixels', width, height, stretch } }) as const;

test('says what the settings are when nothing was changed', () => {
  expect(summary()).toBe('Quality 80, same dimensions');
  expect(summary({ format: 'png' })).toBe('Same dimensions');
});

test('names everything that was changed', () => {
  const target = { targetBytes: 50_000 };
  for (const [change, wanted] of [
    [{ ...target, ...pixels(200, 230), color: 'grayscale' }, 'Under 50 KB, 200 × 230, grayscale'],
    [{ quality: 35 }, 'Quality 35, same dimensions'],
    [target, 'Under 50 KB'],
    // As typed, not rounded.
    [{ targetBytes: 2_345_000 }, 'Under 2345 KB'],
    [{ ...target, allowShrink: false }, 'Under 50 KB, not shrunk to fit'],
    [{ resize: { mode: 'percent', percent: 50 } }, 'Quality 80, scaled to 50%'],
    [pixels(1200, null), 'Quality 80, 1200 wide'],
    [pixels(null, 800), 'Quality 80, 800 high'],
    [pixels(null, null), 'Quality 80, same dimensions'],
    [pixels(200, 230, true), 'Quality 80, stretched to 200 × 230'],
    [{ color: 'black-white' }, 'Quality 80, same dimensions, black and white'],
    [{ brightness: 20, contrast: -5 }, 'Quality 80, same dimensions, brightness +20, contrast -5'],
    [{ keepMetadata: true }, 'Quality 80, same dimensions, camera and location details kept'],
  ] as const) {
    expect(summary(change)).toBe(wanted);
  }
});

test('leaves out what does nothing for the format', () => {
  expect(summary({ format: 'png', quality: 35, keepMetadata: true })).toBe('Same dimensions');
});

test('never puts a number and its unit, or two dimensions, on two lines', () => {
  expect(summaryOf({ ...DEFAULTS, targetBytes: 50_000, ...pixels(200, 230) })).toBe(
    'Under 50\u00a0KB, 200\u00a0×\u00a0230',
  );
});
