import { describe, expect, test } from 'vitest';
import { cleanSignature, onWhite, type Pixels } from './signature.ts';

/** Paper of one brightness, with a dark stroke and a soft shadow on one side. */
function scan(): Pixels {
  const width = 100;
  const height = 60;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      let level = 235 - (x < 20 ? 25 : 0); // shadow along the left edge
      if (x >= 40 && x < 70 && y >= 25 && y < 28) level = 30; // the stroke
      data.set([level, level, level, 255], at);
    }
  }
  return { data, width, height };
}

describe('cleaning a signature', () => {
  test('paper and shadow go clear, ink stays', () => {
    const out = cleanSignature(scan());
    expect(out).not.toBeNull();
    if (!out) return;
    const alphas = Array.from({ length: out.width * out.height }, (_, i) => out.data[i * 4 + 3]);
    expect(alphas.filter((a) => a === 255).length).toBeGreaterThan(60);
    // Only the stroke is left, so the picture is trimmed to it plus a margin.
    expect(out.width).toBeLessThan(45);
    expect(out.height).toBeLessThan(10);
    // Corners are clear.
    expect(out.data[3]).toBe(0);
  });

  test('ink is dark, whatever color the pen was', () => {
    const out = cleanSignature(scan());
    const solid = out?.data.findIndex((_, i) => i % 4 === 3 && out.data[i] === 255) ?? -1;
    expect(solid).toBeGreaterThan(-1);
    expect(out?.data.slice(solid - 3, solid)).toEqual(Uint8ClampedArray.from([17, 17, 17]));
  });

  test('a blank page has no signature', () => {
    const blank = new Uint8ClampedArray(40 * 40 * 4).fill(240);
    expect(cleanSignature({ data: blank, width: 40, height: 40 })).toBeNull();
  });

  test('a drawing on a transparent canvas works too', () => {
    const data = new Uint8ClampedArray(40 * 20 * 4);
    for (let x = 10; x < 30; x++) data.set([0, 0, 0, 255], (10 * 40 + x) * 4);
    const out = cleanSignature({ data, width: 40, height: 20 });
    expect(out).not.toBeNull();
  });
});

describe('on white', () => {
  test('is the asked shape, white, with the ink in the middle', () => {
    const signature = cleanSignature(scan());
    if (!signature) throw new Error('no signature');
    const out = onWhite(signature, 3);
    expect(Math.abs(out.width / out.height - 3)).toBeLessThan(0.05);
    expect(Array.from(out.data.slice(0, 4))).toEqual([255, 255, 255, 255]);
    let dark = 0;
    for (let i = 0; i < out.data.length; i += 4) if ((out.data[i] ?? 255) < 100) dark++;
    expect(dark).toBeGreaterThan(30);
  });
});
