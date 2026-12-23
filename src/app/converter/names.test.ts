import { expect, test } from 'vitest';
import { outputName } from './names.ts';

test('keeps the name, changes the extension and never repeats a name', () => {
  expect(outputName('holiday.photo.HEIC', 'jpg', new Set())).toBe('holiday.photo.jpg');
  expect(outputName('a.png', 'jpg', new Set(['a.jpg', 'a (2).jpg']))).toBe('a (3).jpg');
  expect(outputName('A.png', 'jpg', new Set(['a.jpg']))).toBe('A (2).jpg');
  expect(outputName('../.png', 'webp', new Set())).toBe('.._.webp');
  expect(outputName('.png', 'webp', new Set())).toBe('picture.webp');
});
