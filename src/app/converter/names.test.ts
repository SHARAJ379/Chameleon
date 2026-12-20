import { expect, test } from 'vitest';
import { formatBytes, outputName } from './names.ts';

test('keeps the name, changes the extension and never repeats a name', () => {
  expect(outputName('holiday.photo.HEIC', 'jpg', new Set())).toBe('holiday.photo.jpg');
  expect(outputName('a.png', 'jpg', new Set(['a.jpg', 'a (2).jpg']))).toBe('a (3).jpg');
  expect(outputName('A.png', 'jpg', new Set(['a.jpg']))).toBe('A (2).jpg');
  expect(outputName('../.png', 'webp', new Set())).toBe('.._.webp');
  expect(outputName('.png', 'webp', new Set())).toBe('picture.webp');
});

test('writes sizes the way form portals count them', () => {
  expect([999, 50_000, 999_600, 2_450_000].map(formatBytes)).toEqual([
    '999 B',
    '50 KB',
    '1.0 MB',
    '2.5 MB',
  ]);
});
