import type { Preset } from '../../presets/types.ts';
import { byteRange, formatKB, validate, type Facts } from '../../presets/validate.ts';
import type { Codecs } from '../image/codecs.ts';
import { convertToSrgb } from '../image/color-profile.ts';
import { detectFormat, inspect } from '../image/inspect.ts';
import {
  createRaster,
  flattenOnWhite,
  hasTransparency,
  scaleSize,
  type Raster,
  type Size,
} from '../image/raster.ts';
import { fitQuality } from '../image/target-size.ts';
import type { Limits } from '../registry.ts';
import { Failure, type ConversionError } from '../types.ts';
import { readDpi, setDpi } from './jfif.ts';
import type { MakeResult, OpenResult, Rect, Unmade } from './types.ts';

const PREVIEW_SIDE = 1600;
const LOWEST_QUALITY = 10;
/** Smaller dimensions are offered so that the file fits at this quality, not at the lowest. */
const OFFERED_QUALITY = 40;
/** Under this, a picture that fits is worth a closer look. */
const POOR_QUALITY = 35;
const LARGEST_SIDE = 4000;

export function openForCrop(codecs: Codecs, limits: Limits, input: Blob): Promise<OpenResult> {
  return guard(async (): Promise<OpenResult> => {
    const { raster, warnings } = await open(codecs, limits, input);
    const scale = Math.min(1, PREVIEW_SIDE / Math.max(raster.width, raster.height));
    const small = codecs.resize(raster, scaleSize(raster, scale));
    // A copy, because flattening would otherwise change what was decoded.
    const flat = { ...small, data: small.data.slice() };
    flattenOnWhite(flat);
    const bytes = await codecs.encode('jpg', flat, 85);
    return {
      ok: true,
      preview: jpgBlob(bytes),
      width: raster.width,
      height: raster.height,
      warnings,
    };
  });
}

/** The size to save at: what the preset says, or else the crop as it is. */
export function outputSizeFor({ pixels }: Pick<Preset, 'pixels'>, crop: Size): Size {
  if (pixels === undefined) return { width: crop.width, height: crop.height };
  const { minWidth, maxWidth, minHeight, maxHeight } = pixels;
  const grow = Math.max(1, minWidth / crop.width, minHeight / crop.height);
  const shrink = Math.min(1, maxWidth / (crop.width * grow), maxHeight / (crop.height * grow));
  const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(value)));
  return {
    width: clamp(crop.width * grow * shrink, minWidth, maxWidth),
    height: clamp(crop.height * grow * shrink, minHeight, maxHeight),
  };
}

export interface Choice {
  crop: Rect;
  /** Dimensions the user picked after being offered them. */
  size: Size | null;
}

/** Makes a picture for a preset. Only the quality moves to reach the file size. */
export function makePicture(
  codecs: Codecs,
  limits: Limits,
  input: Blob,
  preset: Preset,
  choice: Choice,
): Promise<MakeResult> {
  return guard(async (): Promise<MakeResult> => {
    const { raster: opened, warnings } = await open(codecs, limits, input);
    const cut = cropRaster(opened, choice.crop);
    const size = choice.size ?? outputSizeFor(preset, cut);
    if (size.width * size.height > limits.pixels) {
      throw new Failure('too-large', 'That is more pixels than this device can handle.');
    }
    if (size.width > cut.width * 1.05 || size.height > cut.height * 1.05) {
      warnings.push(
        `The part you chose is only ${String(cut.width)}×${String(cut.height)} pixels, so it was enlarged and may look soft.`,
      );
    }
    const resized = (to: Size) => {
      const out = codecs.resize(cut, to);
      const seeThrough = hasTransparency(out);
      if (seeThrough) flattenOnWhite(out);
      return { raster: out, seeThrough };
    };
    const { raster, seeThrough } = resized(size);
    if (seeThrough) {
      warnings.push('JPG has no transparency, so see-through areas are now white.');
    }

    const jpg = async (of: Raster, quality: number) => {
      const bytes = await codecs.encode('jpg', of, quality, { evenSteps: true });
      return preset.dpi === undefined ? bytes : setDpi(bytes, preset.dpi.value);
    };
    const encode = (quality: number) => jpg(raster, quality);
    const { min, max } = byteRange(preset);
    let best: Uint8Array | undefined;
    if (max === Infinity) best = await encode(92);
    else {
      const range = { min: LOWEST_QUALITY, max: 100 };
      const fit = (await fitQuality(encode, max, range)).best;
      best = fit?.bytes;
      if (fit && fit.quality < POOR_QUALITY) {
        warnings.push(
          'The picture was saved at very low quality to fit. Zoom in and check that it is still clear.',
        );
      }
    }
    if (best === undefined) {
      const smallest = await encode(LOWEST_QUALITY);
      return unreachable(preset, size, true, smallest, await encode(OFFERED_QUALITY));
    }
    if (best.length < min) {
      const largest = await encode(100);
      const unmade = unreachable(preset, size, false, largest, largest);
      // Unless the dimensions are required, the offer is one that is known to reach the minimum.
      if (preset.pixels?.rule === 'required') return unmade;
      const larger = await smallestReaching(size, async (to) => {
        return (await jpg(resized(to).raster, 100)).length >= min;
      });
      const rest: Unmade = { ok: false, code: unmade.code, message: unmade.message };
      return larger === null ? rest : { ...rest, suggestion: larger };
    }

    const name = `${preset.fileName ?? preset.id}.jpg`;
    // Opens the finished file again. The checklist speaks about this file, not about the settings.
    const facts = await readFacts(codecs, best, name);
    if (facts.width !== size.width || facts.height !== size.height) {
      throw new Failure(
        'check-failed',
        'The new file didn’t pass its check, so it was thrown away. Please report this.',
      );
    }
    return { ok: true, blob: jpgBlob(best), name, checks: validate(preset, facts), warnings };
  });
}

/** The smallest size of the same shape, larger than `size`, that `reaches`. */
async function smallestReaching(
  size: Size,
  reaches: (size: Size) => Promise<boolean>,
): Promise<Size | null> {
  const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));
  const steps = divisor(size.width, size.height);
  const at = (step: number) => ({
    width: (size.width / steps) * step,
    height: (size.height / steps) * step,
  });
  const most = Math.floor((LARGEST_SIDE * steps) / Math.max(size.width, size.height));
  if (steps >= most) return null;
  let short = steps;
  let enough = Math.min(most, Math.ceil(steps * 1.5));
  while (!(await reaches(at(enough)))) {
    if (enough >= most) return null;
    short = enough;
    enough = Math.min(most, Math.ceil(enough * 1.5));
  }
  while (enough - short > 1) {
    const middle = Math.floor((short + enough) / 2);
    if (await reaches(at(middle))) enough = middle;
    else short = middle;
  }
  return at(enough);
}

/** Reads a file that is offered as it is, and checks it against the preset. */
export function checkFile(
  codecs: Codecs,
  preset: Preset,
  file: Blob,
  name: string,
): Promise<MakeResult> {
  return guard(async (): Promise<MakeResult> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const checks = validate(preset, await readFacts(codecs, bytes, name));
    return { ok: true, blob: file, name, checks, warnings: [] };
  });
}

export async function readFacts(codecs: Codecs, bytes: Uint8Array, name: string): Promise<Facts> {
  const base = { bytes: bytes.length, name };
  if (String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-') {
    return { ...base, format: 'pdf', width: null, height: null, hasColor: null, dpi: null };
  }
  const format = detectFormat(bytes);
  if (format === null) {
    throw new Failure('unsupported', 'This isn’t a picture or a PDF that Chameleon can check.');
  }
  // A copy, because decoding may hand the buffer to the codec.
  const { raster } = await codecs.decode(format, new Uint8Array(bytes));
  return {
    ...base,
    format,
    width: raster.width,
    height: raster.height,
    hasColor: hasColor(raster),
    dpi: format === 'jpg' ? readDpi(bytes) : null,
  };
}

/** Gray pictures saved as colour still carry a little noise, so small differences don't count. */
export function hasColor({ data }: Raster): boolean {
  let coloured = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 24) coloured++;
  }
  return coloured > data.length / 4 / 200;
}

export function cropRaster(raster: Raster, rect: Rect): Raster {
  const x = Math.min(raster.width - 1, Math.max(0, Math.round(rect.x)));
  const y = Math.min(raster.height - 1, Math.max(0, Math.round(rect.y)));
  const width = Math.min(raster.width - x, Math.max(1, Math.round(rect.width)));
  const height = Math.min(raster.height - y, Math.max(1, Math.round(rect.height)));
  const out = createRaster(width, height);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * raster.width + x) * 4;
    out.data.set(raster.data.subarray(from, from + width * 4), row * width * 4);
  }
  return out;
}

export async function open(codecs: Codecs, limits: Limits, input: Blob) {
  if (input.size > limits.bytes) {
    throw new Failure(
      'too-large',
      `This file is over ${String(limits.bytes / 1e6)} MB, the most Chameleon can open.`,
    );
  }
  const bytes = new Uint8Array(await input.arrayBuffer());
  const source = inspect(bytes);
  if (source.width * source.height > limits.pixels) {
    throw new Failure('too-large', 'This picture has too many pixels for this device.');
  }
  const { raster, warnings } = await codecs.decode(source.format, bytes);
  warnings.unshift(...source.warnings);
  if (source.profile !== null && !convertToSrgb(raster, source.profile)) {
    warnings.push('Chameleon couldn’t read the color profile, so colors may shift slightly.');
  }
  return { raster, warnings };
}

const jpgBlob = (bytes: Uint8Array) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });

function unreachable(
  preset: Preset,
  size: Size,
  tooBig: boolean,
  extreme: Uint8Array,
  /** The file whose size the offered dimensions are worked out from. */
  basis: Uint8Array,
): Unmade {
  const { min, max } = byteRange(preset);
  const at = `At ${String(size.width)}×${String(size.height)} pixels`;
  const message = tooBig
    ? `${at} the file can’t get under ${String(preset.sizeKB?.max)} KB: the smallest is ${formatKB(extreme.length)}.`
    : `${at} the file can’t reach ${String(preset.sizeKB?.min)} KB: the largest is ${formatKB(extreme.length)}.`;
  const factor = Math.sqrt((tooBig ? max : min) / basis.length) * (tooBig ? 0.95 : 1.15);
  let suggestion = scaleSize(size, factor);
  if (preset.pixels?.rule === 'required') suggestion = outputSizeFor(preset, suggestion);
  const changes = suggestion.width !== size.width || suggestion.height !== size.height;
  const usable = changes && Math.max(suggestion.width, suggestion.height) <= LARGEST_SIDE;
  return { ok: false, code: 'target-unreachable', message, ...(usable ? { suggestion } : {}) };
}

export async function guard<T>(work: () => Promise<T>): Promise<T | ConversionError> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    return { ok: false, code: error.code, message: error.message };
  }
}
