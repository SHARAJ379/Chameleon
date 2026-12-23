import { expect, it } from 'vitest';
import { targetOf } from './reorder.ts';

it('moves by one in a list, and by a row in a grid, but never past the ends', () => {
  expect(targetOf('ArrowUp', 1, 3, 1)).toBe(0);
  expect(targetOf('ArrowUp', 0, 3, 1)).toBe(0);
  expect(targetOf('ArrowDown', 2, 3, 1)).toBe(2);
  expect(targetOf('ArrowDown', 1, 10, 4)).toBe(5);
  expect(targetOf('ArrowDown', 8, 10, 4)).toBe(8);
  expect(targetOf('ArrowRight', 3, 10, 4)).toBe(4);
  expect(targetOf('Tab', 3, 10, 4)).toBe(3);
});
