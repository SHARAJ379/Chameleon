import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { move, ratiosFor, resize, scale, startingCrop } from '../../app/presets/crop.ts';
import type { Preset } from '../../presets/types.ts';
import { passes } from '../../presets/validate.ts';
import { Codecs } from '../image/codecs.ts';
import { detectFormat, inspect } from '../image/inspect.ts';
import { createRaster } from '../image/raster.ts';
import { isProgressive, loadAllModules } from '../image/modules.test-helpers.ts';
import { readDpi, setDpi } from './jfif.ts';
import { checkFile, makePicture, openForCrop, outputSizeFor } from './make.ts';
import { arrange, makeSheet } from './sheet.ts';
import type { Made, MakeResult } from './types.ts';

const codecs = new Codecs(loadAllModules());
const limits = { bytes: 100_000_000, pixels: 50_000_000 };
const fixture = (name: string) => new Blob([readFileSync(`src/engine/fixtures/${name}`)]);
const preset = (id: string) => JSON.parse(readFileSync(`src/presets/${id}.json`, 'utf8')) as Preset;
const whole = { x: 0, y: 0, width: 600, height: 750 };

const make = (id: string, crop = whole, size: { width: number; height: number } | null = null) =>
  makePicture(codecs, limits, fixture('detailed.jpg'), preset(id), { crop, size });

function made(result: MakeResult): Made {
  if (!result.ok) throw new Error(result.message);
  return result;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('making a picture for a preset', () => {
  it.each([
    'jee-main-photo',
    'jee-main-signature',
    'neet-ug-photo',
    'neet-ug-signature',
    'cuet-ug-photo',
    'cuet-ug-signature',
    'ssc-cgl-signature',
    'upsc-photo',
    'upsc-signature',
    'ibps-photo',
    'ibps-thumb',
    'passport-india-photo',
  ])('%s passes its own checklist', async (id) => {
    const rules = preset(id);
    const crop = startingCrop({ width: 600, height: 750 }, ratiosFor(rules), rules.cropRatio);
    let result = await make(id, crop);
    // Noise is far bigger than a photo, so a few need the smaller size the user would be offered.
    if (!result.ok && result.suggestion && !rules.pixels) {
      result = await make(id, crop, result.suggestion);
    }
    const output = made(result);
    expect(output.checks.filter(({ status }) => !['pass', 'none'].includes(status))).toEqual([]);
    expect(passes(output.checks)).toBe(true);
    expect(detectFormat(await bytesOf(output.blob))).toBe('jpg');
  });

  it('ibps-signature can’t reach its minimum at the preferred size, so it offers more', async () => {
    const rules = preset('ibps-signature');
    const crop = startingCrop({ width: 600, height: 750 }, ratiosFor(rules));
    const first = await make('ibps-signature', crop);
    expect(!first.ok && first.message).toMatch(/At 140×60 pixels.*can’t reach 10 KB/);
    const offer = !first.ok ? first.suggestion : undefined;
    expect(offer?.width).toBeGreaterThan(140);

    const output = made(await make('ibps-signature', crop, offer));
    expect(passes(output.checks)).toBe(true);
    expect(output.checks.filter(({ status }) => status === 'warn').map((c) => c.label)).toEqual([
      'Dimensions',
    ]);
  });

  // A very plain picture makes a very small file, so it is the hardest to make big enough. UPSC's
  // signature is left out: its dimensions are required, so no other size is offered beyond them.
  it.each(
    readdirSync('src/presets')
      .filter((file) => file.endsWith('.json'))
      .map((file) => preset(file.replace('.json', '')))
      .filter((rules) => rules.formats.includes('jpg') && rules.sizeKB?.min !== undefined)
      .filter((rules) => rules.pixels?.rule !== 'required'),
  )(
    '$id never leaves a very plain picture stuck',
    async (rules) => {
      const plain = createRaster(600, 750);
      plain.data.fill(255);
      for (let i = 0; i < plain.data.length; i += 4) {
        const x = (i / 4) % 600;
        const y = Math.floor(i / 2400);
        // A signature is a line of ink on paper. Anything else is one flat color.
        if (rules.document !== 'signature') plain.data.set([180, 120, 90], i);
        else if (x >= 100 && x < 500 && y >= 375 && y < 381) plain.data.set([0, 0, 0], i);
      }
      const input = new Blob([new Uint8Array(await codecs.encode('png', plain, 100))]);
      const crop = startingCrop(plain, ratiosFor(rules), rules.cropRatio);
      const attempt = (size: { width: number; height: number } | null) =>
        makePicture(codecs, limits, input, rules, { crop, size });
      let result = await attempt(null);
      // One press is enough: what is offered reaches the size the first time.
      if (!result.ok && result.suggestion) result = await attempt(result.suggestion);
      expect(passes(made(result).checks)).toBe(true);
    },
    30_000,
  );

  it('offers the smallest size of the same shape when a preferred one is too small', async () => {
    const crop = startingCrop({ width: 600, height: 750 }, ratiosFor(preset('ibps-signature')));
    const first = await make('ibps-signature', crop);
    const offer = !first.ok ? first.suggestion : undefined;
    if (offer === undefined) throw new Error('Nothing was offered');
    expect(offer.width / offer.height).toBe(140 / 60);
    const smaller = { width: offer.width - 7, height: offer.height - 3 };
    expect(await make('ibps-signature', crop, smaller)).toMatchObject({ ok: false });
  });

  it('never changes the dimensions on its own, and offers others instead', async () => {
    const rules: Preset = {
      ...preset('ibps-photo'),
      pixels: { rule: 'preferred', minWidth: 600, maxWidth: 600, minHeight: 750, maxHeight: 750 },
      sizeKB: { max: 2 },
    };
    const options = { crop: whole, size: null };
    const result = await makePicture(codecs, limits, fixture('detailed.jpg'), rules, options);
    expect(result).toMatchObject({ ok: false, code: 'target-unreachable' });
    expect(!result.ok && result.message).toMatch(/At 600×750 pixels.*under 2 KB/);
    const offer = !result.ok ? result.suggestion : undefined;
    expect(offer?.width).toBeLessThan(600);

    // The offered size fits at a readable quality, so there is nothing to warn about.
    const smaller = await makePicture(codecs, limits, fixture('detailed.jpg'), rules, {
      crop: whole,
      size: offer ?? null,
    });
    expect(made(smaller).warnings.join()).not.toContain('very low quality');
  });

  it('says when the minimum size is out of reach, and offers more pixels', async () => {
    const rules: Preset = { ...preset('ibps-signature'), sizeKB: { min: 100, max: 200 } };
    const options = { crop: whole, size: null };
    const result = await makePicture(codecs, limits, fixture('detailed.jpg'), rules, options);
    expect(!result.ok && result.message).toMatch(/can’t reach 100 KB/);
    expect(!result.ok && result.suggestion?.width).toBeGreaterThan(140);
  });

  it('cuts out the chosen part and writes the DPI', async () => {
    const output = made(await make('ibps-thumb', { x: 10, y: 20, width: 100, height: 100 }));
    const bytes = await bytesOf(output.blob);
    expect(inspect(bytes)).toMatchObject({ width: 240, height: 240 });
    expect(readDpi(bytes)).toBe(200);
    expect(output.warnings.join()).toContain('enlarged');
  });

  it('makes a large picture the thorough way, because its size limit is what counts', async () => {
    const pixels = { minWidth: 1500, maxWidth: 1500, minHeight: 1875, maxHeight: 1875 };
    const rules: Preset = { ...preset('ibps-photo'), pixels: { rule: 'required', ...pixels } };
    const options = { crop: whole, size: null };
    const large = { ...rules, sizeKB: {} };
    const output = await makePicture(codecs, limits, fixture('detailed.jpg'), large, options);
    expect(isProgressive(await bytesOf(made(output).blob))).toBe(true);
  });

  it('opens a picture for cropping at its real size', async () => {
    const opened = await openForCrop(codecs, limits, fixture('scene.heic'));
    expect(opened).toMatchObject({ ok: true, width: 96, height: 64 });
  });

  it('crops a turned AVIF as it is seen, not as it is stored', async () => {
    const stored = fixture('turned-6.avif');
    expect(inspect(await bytesOf(stored))).toMatchObject({ width: 64, height: 96 });
    expect(await openForCrop(codecs, limits, stored)).toMatchObject({ width: 96, height: 64 });

    // The green square is at the bottom right of the upright picture.
    const crop = { x: 58, y: 34, width: 28, height: 20 };
    const rules: Preset = { ...preset('jee-main-photo'), sizeKB: {} };
    const output = made(await makePicture(codecs, limits, stored, rules, { crop, size: null }));
    const { raster } = await codecs.decode('jpg', await bytesOf(output.blob));
    expect([raster.width, raster.height]).toEqual([28, 20]);
    for (let i = 0; i < raster.data.length; i += 4) {
      const [r = 0, g = 0, b = 0] = raster.data.subarray(i, i + 3);
      expect(Math.abs(r - 30) + Math.abs(g - 160) + Math.abs(b - 70)).toBeLessThan(30);
    }
  });

  it('explains a file that isn’t a picture', async () => {
    const opened = await openForCrop(codecs, limits, new Blob(['hello']));
    expect(opened).toMatchObject({ ok: false, code: 'unsupported' });
  });
});

describe('checking a file as it is', () => {
  it('fails a picture that breaks the rules, with what it really is', async () => {
    const file = fixture('scene.png');
    const result = made(await checkFile(codecs, preset('passport-india-photo'), file, 'a.png'));
    expect(passes(result.checks)).toBe(false);
    expect(result.checks.map(({ status, actual }) => [status, actual])).toEqual([
      ['none', 'PNG'],
      ['fail', '96×64'],
      ['none', '0.3 KB'],
      ['pass', 'colour'],
    ]);
  });

  it('passes and fails PDFs by size', async () => {
    const rules = preset('jee-main-certificate');
    const check = async (name: string) =>
      passes(made(await checkFile(codecs, rules, fixture(`pdf/${name}`), name)).checks);
    expect(await check('photo.pdf')).toBe(true);
    expect(await check('text.pdf')).toBe(false);
  });
});

describe('DPI', () => {
  it('is added to a JPG that has no JFIF header', () => {
    const bare = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    expect(readDpi(bare)).toBeNull();
    const marked = setDpi(bare, 300);
    expect(readDpi(marked)).toBe(300);
    expect(readDpi(setDpi(marked, 72))).toBe(72);
    expect(setDpi(marked, 72)).toHaveLength(marked.length);
  });
});

describe('the photo sheet', () => {
  it('lays out as many photos as fit on the paper', () => {
    const { places, photo, page } = arrange({ paper: '4x6', widthMm: 35, heightMm: 45 });
    expect(photo).toEqual({ width: 413, height: 531 });
    expect(places).toHaveLength(8);
    for (const { x, y } of places) {
      expect(x + photo.width).toBeLessThan(page.width);
      expect(y + photo.height).toBeLessThan(page.height);
    }
  });

  it('is a 300 DPI JPG of the paper', async () => {
    const layout = { paper: 'a4', widthMm: 35, heightMm: 45 } as const;
    const sheet = made(await makeSheet(codecs, limits, fixture('detailed.jpg'), whole, layout));
    const bytes = await bytesOf(sheet.blob);
    expect(inspect(bytes)).toMatchObject({ width: 2480, height: 3508 });
    expect(readDpi(bytes)).toBe(300);
    // Encoding a whole A4 page takes more than the usual 5 seconds on a busy or slow machine.
  }, 30_000);
});

describe('the crop box', () => {
  const image = { width: 1000, height: 800 };
  const free = { min: 0, max: Infinity };
  const box = { x: 100, y: 100, width: 200, height: 200 };

  it('starts as large as the shape allows, in the middle', () => {
    expect(startingCrop(image, free)).toEqual({ x: 0, y: 0, ...image });
    expect(startingCrop(image, { min: 1, max: 1 })).toEqual({
      x: 100,
      y: 0,
      width: 800,
      height: 800,
    });
  });

  it('stays inside the picture', () => {
    expect(move(box, -500, 5000, image)).toEqual({ ...box, x: 0, y: 600 });
    expect(scale(box, 100, image)).toMatchObject({ width: 800, height: 800 });
    expect(resize(box, 'se', 5000, 5000, image, free)).toEqual({
      x: 100,
      y: 100,
      width: 900,
      height: 700,
    });
  });

  it('keeps a fixed shape while a corner is dragged', () => {
    const square = { min: 1, max: 1 };
    expect(resize(box, 'nw', -50, 0, image, square)).toEqual({
      x: 50,
      y: 50,
      width: 250,
      height: 250,
    });
  });

  it('keeps a shape within its range', () => {
    const range = ratiosFor(preset('upsc-signature'));
    const wide = resize(box, 'se', 600, 0, image, range);
    expect(wide.width / wide.height).toBeCloseTo(500 / 350);
    expect(outputSizeFor(preset('upsc-signature'), wide)).toEqual({ width: 500, height: 350 });
    expect(outputSizeFor(preset('upsc-signature'), { width: 100, height: 100 })).toEqual({
      width: 350,
      height: 350,
    });
  });
});
