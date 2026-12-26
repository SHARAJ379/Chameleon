import { describe, expect, test } from 'vitest';
import type { TextRun } from './render.ts';
import { layoutText } from './text.ts';

const run = (text: string, x: number, width: number): TextRun => ({
  text,
  x,
  y: 700,
  width,
  size: 10,
});

const read = (...runs: TextRun[]) => layoutText([runs], 'txt').text;

describe('the pieces of a line', () => {
  test('keep a space that is a piece of its own', () => {
    expect(read(run('device.', 0, 34), run(' ', 34, 1), run('ಉ', 35, 9))).toBe('device. ಉ\n');
  });

  test('get a space where there is a gap after the real width of a piece', () => {
    // Narrow letters: a guess from their number would reach past the next word.
    expect(read(run('illicit', 0, 20), run('lill', 23, 9))).toBe('illicit lill\n');
  });

  test('are joined where they touch, however wide the letters', () => {
    // Wide letters: a guess from their number would fall short and part the word.
    expect(read(run('MMMM', 0, 36), run('MM', 36, 18))).toBe('MMMMMM\n');
  });

  test('drop a stray space before a comma, after a letter whose script joins', () => {
    expect(read(run('हिन्दी', 0, 20), run(' ', 20, 3), run(', café', 23, 25))).toBe('हिन्दी, café\n');
    expect(read(run('word', 0, 20), run(' ', 20, 3), run(', next', 23, 25))).toBe('word , next\n');
  });

  test('make no line of their own when they are only spaces', () => {
    expect(layoutText([[run(' ', 0, 3)]], 'txt')).toMatchObject({ empty: [1], characters: 0 });
  });
});
