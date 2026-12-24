import { readFileSync } from 'node:fs';
import exifr from 'exifr';
import { describe, expect, test, vi } from 'vitest';
import { limitsFor } from '../registry.ts';
import type { ConversionError, ImageOptions, InputFormat, OutputFormat, Result } from '../types.ts';
import { Codecs } from './codecs.ts';
import { createImageConverter } from './convert.ts';
import { avifTurns, detectFormat } from './inspect.ts';
import { patchwork } from './large-target.ts';
import { createRaster, flattenOnWhite, type Raster, type Size } from './raster.ts';
import { isProgressive, loadAllModules } from './modules.test-helpers.ts';

const INPUTS: readonly InputFormat[] = ['jpg', 'png', 'webp', 'avif', 'gif', 'bmp', 'heic'];
const OUTPUTS: readonly OutputFormat[] = ['jpg', 'png', 'webp', 'avif'];

const DEFAULTS: ImageOptions = {
  format: 'png',
  quality: 90,
  targetBytes: null,
  allowShrink: true,
  sizing: 'free',
  resize: { mode: 'none' },
  color: 'original',
  brightness: 0,
  contrast: 0,
  keepMetadata: false,
};

const modules = loadAllModules();
const codecs = new Codecs(modules);
const convertImage = createImageConverter(modules, limitsFor(undefined));

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));

const run = (input: Uint8Array<ArrayBuffer>, options: Partial<ImageOptions> = {}) =>
  convertImage(new Blob([input]), { ...DEFAULTS, ...options }, () => undefined);

function succeeded(result: Result | ConversionError): Result {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

async function bytesOf(result: Result): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await result.blob.arrayBuffer());
}

async function pixelsOf(result: Result): Promise<Raster> {
  return (await codecs.decode(result.format, await bytesOf(result))).raster;
}

const open = async (name: string, format: InputFormat) =>
  (await codecs.decode(format, fixture(name))).raster;

/** Mean difference per channel, 0 to 255, over the color channels of visible pixels. */
function difference(a: Raster, b: Raster): number {
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (b.data[i + 3] === 0) continue;
    for (let c = i; c < i + 3; c++) sum += Math.abs((a.data[c] ?? 0) - (b.data[c] ?? 0));
    count += 3;
  }
  return sum / count;
}

/** Fine grain over a gradient: about as hard to compress as a detailed photo. */
async function detailedPng(width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const data = new Uint8ClampedArray(width * height * 4);
  let seed = 1;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 48271) % 2147483647;
    const grain = (seed % 40) - 20;
    data[i] = 128 + 90 * Math.sin(i / 900) + grain;
    data[i + 1] = 40 + (i / data.length) * 160 + grain;
    data[i + 2] = 120 + grain;
    data[i + 3] = 255;
  }
  return new Uint8Array(await codecs.encode('png', { data, width, height }, 100));
}

describe('every input to every output', () => {
  test.each(INPUTS.flatMap((from) => OUTPUTS.map((to) => [from, to] as const)))(
    '%s to %s matches the golden image',
    async (from, to) => {
      const result = succeeded(await run(fixture(`scene.${from}`), { format: to }));
      const bytes = await bytesOf(result);
      expect(detectFormat(bytes)).toBe(to);
      expect(result.warnings).toEqual([]);
      expect(difference(await pixelsOf(result), await open('scene.png', 'png'))).toBeLessThan(4);
    },
  );
});

describe('an AVIF that asks to be turned or flipped', () => {
  // One file for each of EXIF's numbers for it, all showing the scene once they are upright.
  test.each([2, 3, 4, 5, 6, 7, 8])('opens upright, number %i', async (number) => {
    const result = succeeded(await run(fixture(`turned-${String(number)}.avif`)));
    expect(result.warnings).toEqual([]);
    expect(difference(await pixelsOf(result), await open('scene.png', 'png'))).toBeLessThan(4);
  });

  test('ignores what is asked for another picture in the file', () => {
    const bytes = fixture('turned-7.avif');
    expect(avifTurns(bytes)).toEqual([{ quarters: 3 }, { flip: 'rows' }]);
    // The table says which picture its list is for: a box name, then 8 bytes, then the number.
    const at = String.fromCharCode(...bytes).indexOf('ipma') + 12;
    expect([bytes[at], bytes[at + 1]]).toEqual([0, 1]);
    bytes[at + 1] = 2;
    expect(avifTurns(bytes)).toEqual([]);
  });
});

describe('transparency', () => {
  test.each(['png', 'webp', 'avif'] as const)('survives %s', async (format) => {
    const result = succeeded(await run(fixture(`cutout.${format}`), { format }));
    const { data, width } = await pixelsOf(result);
    expect(data[3]).toBe(255);
    expect(data[(width - 1) * 4 + 3]).toBe(0);
  });

  test('turns white in JPG, with a warning', async () => {
    const result = succeeded(await run(fixture('cutout.png'), { format: 'jpg' }));
    const { data, width } = await pixelsOf(result);
    expect(data[(width - 1) * 4]).toBeGreaterThan(250);
    expect(result.warnings.join()).toContain('now white');
  });
});

describe('metadata', () => {
  const SECRET = 'SecretCamera';
  const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

  test.each(['phone.jpg', 'located.heic', 'located.webp', 'located.png'])(
    'in %s is removed from every output',
    async (name) => {
      const input = fixture(name);
      expect(text(input)).toContain(SECRET);
      for (const format of OUTPUTS) {
        const bytes = await bytesOf(succeeded(await run(input, { format })));
        expect(text(bytes)).not.toMatch(/SecretCamera|Exif|eXIf|xmpmeta|EXIF|ICC_PROFILE|iCCP/);
        if (format !== 'webp')
          expect(await exifr.parse(bytes, true).catch(() => undefined)).toSatisfy(hasNoCameraData);
      }
    },
  );

  test('stays from JPG to JPG when asked, without a second rotation or the old thumbnail', async () => {
    const input = fixture('phone.jpg');
    expect(await exifr.thumbnail(input)).toBeDefined();
    const result = succeeded(await run(input, { format: 'jpg', keepMetadata: true }));
    const bytes = await bytesOf(result);
    const details = (await exifr.parse(bytes, { translateValues: false })) as Record<
      string,
      unknown
    >;
    expect(details).toMatchObject({ Make: SECRET, Orientation: 1 });
    expect(details['latitude']).toBeCloseTo(12.967, 2);
    expect(await exifr.thumbnail(bytes)).toBeUndefined();
    expect(text(bytes).split('\xff\xd8\xff')).toHaveLength(2);
    expect(result.warnings).toEqual([]);
  });

  test('says so when it can’t be kept', async () => {
    const result = succeeded(
      await run(fixture('phone.jpg'), { format: 'png', keepMetadata: true }),
    );
    expect(result.warnings.join()).toContain('No photo details were kept');
  });
});

describe('reading', () => {
  test('turns a phone photo upright', async () => {
    const result = succeeded(await run(fixture('phone.jpg')));
    expect(difference(await pixelsOf(result), await open('scene.png', 'png'))).toBeLessThan(4);
  });

  test.each(['wide.png', 'wide.jpg', 'wide.heic'])('keeps the colors of %s', async (name) => {
    const result = succeeded(await run(fixture(name)));
    const scene = await open('scene.png', 'png');
    expect(difference(await pixelsOf(result), scene)).toBeLessThan(3);
    expect(result.warnings).toEqual([]);
  });

  test.each(['animated.gif', 'animated.webp', 'animated.png'])(
    'uses the first frame of %s, and says so',
    async (name) => {
      const result = succeeded(await run(fixture(name)));
      expect(result.warnings.join()).toContain('Only the first frame');
      expect(difference(await pixelsOf(result), await open('scene.png', 'png'))).toBeLessThan(5);
    },
  );

  test('opens a 16-color BMP', async () => {
    const result = succeeded(await run(fixture('palette.bmp')));
    expect(difference(await pixelsOf(result), await open('scene.png', 'png'))).toBeLessThan(20);
  });

  test('adds a preview for HEIC only', async () => {
    const heic = succeeded(await run(fixture('scene.heic')));
    expect(heic.preview?.type).toBe('image/jpeg');
    expect(succeeded(await run(fixture('scene.jpg'))).preview).toBeNull();
  });
});

describe('adjustments', () => {
  const sizeOf = async (resize: ImageOptions['resize']) => {
    const { width, height } = succeeded(await run(fixture('scene.png'), { resize }));
    return [width, height];
  };

  test('resizes by percent, by one side, to fit, and to an exact size', async () => {
    expect(await sizeOf({ mode: 'percent', percent: 50 })).toEqual([48, 32]);
    const pixels = { mode: 'pixels', stretch: false } as const;
    expect(await sizeOf({ ...pixels, width: 192, height: null })).toEqual([192, 128]);
    expect(await sizeOf({ ...pixels, width: 48, height: 48 })).toEqual([48, 32]);
    expect(await sizeOf({ ...pixels, width: 50, height: 60, stretch: true })).toEqual([50, 60]);
  });

  test('grayscale leaves no color, and black and white leaves two values', async () => {
    const gray = await pixelsOf(succeeded(await run(fixture('scene.png'), { color: 'grayscale' })));
    const grays = new Set<number>();
    for (let i = 0; i < gray.data.length; i += 4) {
      expect(gray.data[i]).toBe(gray.data[i + 1]);
      expect(gray.data[i]).toBe(gray.data[i + 2]);
      grays.add(gray.data[i] ?? 0);
    }
    expect(grays.size).toBeGreaterThan(20);

    const mono = await pixelsOf(
      succeeded(await run(fixture('scene.png'), { color: 'black-white' })),
    );
    expect(new Set(mono.data)).toEqual(new Set([0, 255]));
  });

  test('brightness and contrast move the pixels the right way', async () => {
    const stats = async (options: Partial<ImageOptions>) => {
      const { data } = await pixelsOf(succeeded(await run(fixture('scene.png'), options)));
      const values = data.filter((_, i) => i % 4 !== 3);
      const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
      const spread = values.reduce((sum, v) => sum + Math.abs(v - mean), 0) / values.length;
      return { mean, spread };
    };
    const plain = await stats({});
    expect((await stats({ brightness: 40 })).mean).toBeGreaterThan(plain.mean + 20);
    expect((await stats({ brightness: -40 })).mean).toBeLessThan(plain.mean - 20);
    expect((await stats({ contrast: 50 })).spread).toBeGreaterThan(plain.spread * 1.3);
    expect((await stats({ contrast: -50 })).spread).toBeLessThan(plain.spread * 0.7);
  });
});

// Slow work, which a busy machine makes slower still.
const SLOW = { timeout: 60_000 };

describe('large pictures', SLOW, () => {
  // On either side of 2 million pixels.
  const LARGE = { width: 1640, height: 1230 };
  const NOT_LARGE = { width: 1620, height: 1215 };
  const convertAt = async ({ width, height }: Size, format: OutputFormat) => {
    const resize = { mode: 'pixels', width, height, stretch: true } as const;
    return bytesOf(succeeded(await run(fixture('scene.png'), { format, resize, quality: 80 })));
  };
  const encodedAt = async (size: Size, format: OutputFormat, quick: boolean) => {
    const raster = codecs.resize(await open('scene.png', 'png'), size);
    if (format === 'jpg') flattenOnWhite(raster);
    return codecs.encode(format, raster, 80, { quick });
  };

  test.each(['jpg', 'webp'] as const)('%s takes the quick way only above 2 MP', async (format) => {
    const large = await convertAt(LARGE, format);
    expect(large).toEqual(await encodedAt(LARGE, format, true));
    expect(large).not.toEqual(await encodedAt(LARGE, format, false));
    expect(await convertAt(NOT_LARGE, format)).toEqual(await encodedAt(NOT_LARGE, format, false));
  });

  test('under a size limit, the quick way is only for high quality', async () => {
    const resize = { mode: 'pixels', ...LARGE, stretch: true } as const;
    const underLimit = async (targetBytes: number) => {
      const options = { format: 'jpg', targetBytes, allowShrink: false, resize } as const;
      const result = succeeded(await run(fixture('scene.png'), options));
      return { quality: result.quality, progressive: isProgressive(await bytesOf(result)) };
    };
    const low = await underLimit(24_000);
    expect(low.quality).toBeLessThan(75);
    expect(low.progressive).toBe(true);
    const high = await underLimit(400_000);
    expect(high.quality).toBeGreaterThanOrEqual(75);
    expect(high.progressive).toBe(false);
  });

  test('the quick JPG is not progressive, and looks the same', async () => {
    const quick = await encodedAt(LARGE, 'jpg', true);
    const thorough = await encodedAt(LARGE, 'jpg', false);
    expect([isProgressive(quick), isProgressive(thorough)]).toEqual([false, true]);
    const [a, b] = await Promise.all(
      [quick, thorough].map(async (bytes) => codecs.decode('jpg', new Uint8Array(bytes))),
    );
    if (a === undefined || b === undefined) throw new Error('Not decoded');
    expect(difference(a.raster, b.raster)).toBeLessThan(1);
  });
});

describe('target size', () => {
  test('keeps the dimensions when shrinking is allowed but not needed', async () => {
    const options = { format: 'jpg', targetBytes: 100_000, allowShrink: true } as const;
    const result = succeeded(await run(fixture('scene.jpg'), options));
    expect([result.width, result.height]).toEqual([96, 64]);
  });

  // Never over, and the best quality that fits. Where the steps are fine enough, that is 90 to 100%.
  test.each(
    (['jpg', 'webp', 'avif'] as const).flatMap((format) =>
      [40_000, 80_000].map((targetBytes) => ({ format, targetBytes })),
    ),
  )('$format uses the room under $targetBytes bytes', async ({ format, targetBytes }) => {
    const input = await detailedPng(640, 480);
    const result = succeeded(await run(input, { format, targetBytes, allowShrink: false }));
    expect(result.blob.size).toBeLessThanOrEqual(targetBytes);
    expect([result.width, result.height]).toEqual([640, 480]);
    if (format !== 'avif') expect(result.blob.size).toBeGreaterThanOrEqual(targetBytes * 0.9);
    else if (result.blob.size < targetBytes * 0.95) {
      // AVIF moves in coarse steps, so check that the next one really doesn't fit.
      const pixels = (await codecs.decode('png', input)).raster;
      const next = await codecs.encode(format, pixels, (result.quality ?? 0) + 1, {
        evenSteps: true,
      });
      expect(next.length).toBeGreaterThan(targetBytes);
    }
  });

  test.each(OUTPUTS)('%s shrinks when allowed, and says so', async (format) => {
    const options = { format, targetBytes: 8000, allowShrink: true };
    const result = succeeded(await run(await detailedPng(640, 480), options));
    expect(result.blob.size).toBeLessThanOrEqual(8000);
    expect(result.blob.size).toBeGreaterThanOrEqual(8000 * 0.9);
    expect(result.width).toBeLessThan(640);
    expect(result.width / result.height).toBeCloseTo(4 / 3, 1);
    expect(result.warnings.join()).toContain(
      `Resized from 640x480 to ${String(result.width)}x${String(result.height)} to reach 8 KB.`,
    );
  });

  test.each(OUTPUTS)('%s explains a limit it can’t reach', async (format) => {
    const input = await detailedPng(640, 480);
    const pixels = (await codecs.decode('png', input)).raster;
    const smallest = (await codecs.encode(format, pixels, 10, { evenSteps: true })).length;
    const options = { format, targetBytes: Math.floor(smallest * 0.8), allowShrink: false };
    const result = await run(input, options);
    expect(result).toMatchObject({ ok: false, code: 'target-unreachable' });
  });

  test('never changes dimensions for a preset, even if shrinking is allowed', async () => {
    const options = { format: 'jpg', targetBytes: 1500, sizing: 'preset' } as const;
    const result = await run(await detailedPng(640, 480), options);
    expect(result).toMatchObject({ ok: false, code: 'target-unreachable' });
  });

  test('counts kept metadata towards the limit', async () => {
    const options = { format: 'jpg', targetBytes: 2500, keepMetadata: true } as const;
    const result = succeeded(await run(fixture('phone.jpg'), options));
    expect(result.blob.size).toBeLessThanOrEqual(2500);
  });
});

describe('target size of large pictures', SLOW, () => {
  // Smooth in one half and full of grain in the other, so that no single part speaks for the rest.
  const SIZE = { width: 2400, height: 1800 };
  const picture = (): Raster => {
    const raster = createRaster(SIZE.width, SIZE.height);
    let seed = 1;
    for (let i = 0; i < raster.data.length; i += 4) {
      seed = (seed * 48271) % 2147483647;
      const x = (i / 4) % SIZE.width;
      const grain = x < SIZE.width / 2 ? 0 : (seed % 30) - 15;
      raster.data[i] = 128 + 90 * Math.sin(i / 900000) + grain;
      raster.data[i + 1] = 40 + (x / SIZE.width) * 160 + grain;
      raster.data[i + 2] = 120 + grain;
      raster.data[i + 3] = 255;
    }
    return raster;
  };
  const input = codecs.encode('jpg', picture(), 95).then((bytes) => new Uint8Array(bytes));

  /** Converts, and lists the pixels of every picture that was encoded on the way. */
  const runCounted = async (options: Partial<ImageOptions>) => {
    const encode = vi.spyOn(Codecs.prototype, 'encode');
    const result = await run(await input, options);
    const pixels = encode.mock.calls.map(([, { width, height }]) => width * height);
    encode.mockRestore();
    return { result, large: pixels.filter((count) => count > 2_000_000).length };
  };

  test.each(
    (['jpg', 'webp', 'avif'] as const).flatMap((format) =>
      [700_000, 60_000].map((targetBytes) => ({ format, targetBytes })),
    ),
  )('$format under $targetBytes bytes', async ({ format, targetBytes }) => {
    const { result, large } = await runCounted({ format, targetBytes });
    const { blob, width, height, quality } = succeeded(result);
    expect(large).toBeLessThanOrEqual(3);
    expect(blob.size).toBeLessThanOrEqual(targetBytes);
    expect(width / height).toBeCloseTo(4 / 3, 2);
    expect(quality).toBeGreaterThanOrEqual(40);
    if (blob.size < targetBytes * 0.85) {
      // AVIF moves in coarse steps, so check that the next one really doesn't fit.
      expect([format, width]).toEqual(['avif', SIZE.width]);
      const { raster } = await codecs.decode('jpg', await input);
      const next = await codecs.encode(format, raster, (quality ?? 0) + 1, { evenSteps: true });
      expect(next.length).toBeGreaterThan(targetBytes);
    }
  });

  test('keeps the dimensions when only the quality may move, and finds what is within reach', async () => {
    const full = (await codecs.decode('jpg', await input)).raster;
    const smallest = (await codecs.encode('webp', full, 10, { evenSteps: true })).length;
    const options = { format: 'webp', allowShrink: false } as const;
    const tight = await runCounted({ ...options, targetBytes: smallest + 500 });
    expect(succeeded(tight.result)).toMatchObject({ ...SIZE, warnings: [] });
    expect(tight.large).toBeLessThanOrEqual(3);

    const { result } = await runCounted({ ...options, targetBytes: smallest - 500 });
    expect(result).toMatchObject({ ok: false, code: 'target-unreachable' });
    expect(!result.ok && result.message).toContain(
      `the smallest is ${String(Math.ceil(smallest / 1000))} KB`,
    );
  });

  test('counts kept metadata towards the limit', async () => {
    const resize = { mode: 'pixels', ...SIZE, stretch: true } as const;
    const options = { format: 'jpg', targetBytes: 60_000, keepMetadata: true, resize } as const;
    const result = succeeded(await run(fixture('phone.jpg'), options));
    expect(result.blob.size).toBeLessThanOrEqual(60_000);
    expect(await exifr.parse(await bytesOf(result))).toMatchObject({
      Make: expect.any(String) as string,
    });
  });

  test('settings that change the pixels are part of the estimate', async () => {
    const options = { format: 'jpg', targetBytes: 300_000, color: 'black-white' } as const;
    const { result, large } = await runCounted(options);
    expect(succeeded(result).blob.size).toBeLessThanOrEqual(300_000);
    expect(large).toBeLessThanOrEqual(3);
  });

  test.each([
    ['wide', 6000, 400],
    ['tall', 300, 8000],
  ])('takes tiles from all over a %s picture', (_, width, height) => {
    const source = createRaster(width, height);
    for (let i = 0; i < source.data.length; i += 4) {
      const pixel = i / 4;
      const along = width > height ? (pixel % width) / width : pixel / width / height;
      source.data.fill(Math.floor(along * 4) * 60, i, i + 3);
      source.data[i + 3] = 255;
    }
    const tiles = patchwork(codecs, source, { width, height });
    expect(tiles.width * tiles.height).toBeLessThan(1_000_000);
    const shades = new Set(tiles.data.filter((_, i) => i % 4 === 0));
    expect([...shades]).toEqual(expect.arrayContaining([0, 60, 120, 180]));
  });
});

describe('files that can’t be converted', () => {
  test.each(INPUTS)('a %s cut in half never passes as a good file', async (format) => {
    const whole = fixture(`scene.${format}`);
    const result = await run(whole.slice(0, whole.length / 2));
    if (result.ok) expect(result.warnings.join()).toContain('incomplete');
    else expect(result.code).toBe('corrupt');
  });

  test.each(INPUTS)('a %s with only its first bytes is reported as damaged', async (format) => {
    expect(await run(fixture(`scene.${format}`).slice(0, 24))).toMatchObject({
      ok: false,
      code: 'corrupt',
    });
  });

  test('other files are turned away', async () => {
    const text = new TextEncoder().encode('%PDF-1.7 not a picture');
    expect(await run(text)).toMatchObject({ ok: false, code: 'unsupported' });
    expect(await run(new Uint8Array())).toMatchObject({ ok: false, code: 'unsupported' });
    expect(await run(fixture('cmyk.jpg'))).toMatchObject({ ok: false, code: 'unsupported' });
  });

  test('a small file that claims huge dimensions is stopped before it is opened', async () => {
    const bomb = fixture('scene.png');
    new DataView(bomb.buffer).setUint32(16, 60_000);
    new DataView(bomb.buffer).setUint32(20, 60_000);
    expect(await run(bomb)).toMatchObject({ ok: false, code: 'too-large' });
  });

  test('so are sizes that the output format can’t hold', async () => {
    const resize = { mode: 'pixels', width: 17_000, height: 10, stretch: true } as const;
    const result = await run(fixture('scene.png'), { format: 'webp', resize });
    expect(result).toMatchObject({ ok: false, code: 'result-too-large' });
  });

  test('a failure doesn’t affect the next file', async () => {
    const whole = fixture('scene.webp');
    expect((await run(whole.slice(0, 200))).ok).toBe(false);
    expect((await run(whole)).ok).toBe(true);
  });
});

function hasNoCameraData(details: Record<string, unknown> | undefined): boolean {
  return (
    details === undefined || !['Make', 'latitude', 'GPSLatitude'].some((key) => key in details)
  );
}
