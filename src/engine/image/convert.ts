import { OUTPUTS, type Limits } from '../registry.ts';
import {
  Failure,
  type Convert,
  type ImageOptions,
  type InputFormat,
  type Result,
  type Stage,
} from '../types.ts';
import { Codecs } from './codecs.ts';
import { convertToSrgb } from './color-profile.ts';
import { copyExif, insertExif } from './exif.ts';
import { inspect } from './inspect.ts';
import { fitLarge, isLarge, patchwork } from './large-target.ts';
import {
  adjust,
  flattenOnWhite,
  hasTransparency,
  outputSize,
  scaleSize,
  type Raster,
  type Size,
} from './raster.ts';
import { fitQuality, type Attempt } from './target-size.ts';
import type { Modules } from './wasm.ts';

/** Below these, pictures fall apart. The second applies when the dimensions may shrink instead. */
const LOWEST_QUALITY = 10;
const LOWEST_QUALITY_WITH_SHRINKING = 40;
const PREVIEW_SIDE = 1600;
/** Below this, the quick way costs up to a fifth more, which a size limit would take out of the picture. */
const QUICK_UNDER_LIMIT = 75;

type Report = (stage: Stage, fraction: number) => void;

export function createImageConverter(modules: Modules, limits: Limits): Convert<ImageOptions> {
  const codecs = new Codecs(modules);
  return async (input, options, onProgress) => {
    try {
      return await run(codecs, limits, input, options, (stage, fraction) => {
        onProgress({ stage, fraction });
      });
    } catch (error) {
      if (!(error instanceof Failure)) throw error;
      return { ok: false, code: error.code, message: error.message };
    }
  };
}

async function run(
  codecs: Codecs,
  limits: Limits,
  input: Blob,
  options: ImageOptions,
  report: Report,
): Promise<Result> {
  report('opening', 0);
  if (input.size > limits.bytes) {
    throw new Failure(
      'too-large',
      `This file is over ${String(limits.bytes / 1e6)} MB, the most Chameleon can open.`,
    );
  }
  const bytes = new Uint8Array(await input.arrayBuffer());
  const source = inspect(bytes);
  checkPixels(source, limits, 'too-large', 'This picture has');

  const exif = exifToKeep(source.format, options, bytes);
  const { raster: opened, warnings } = await codecs.decode(source.format, bytes);
  warnings.unshift(...source.warnings);
  if (source.hasMoreFrames) {
    warnings.push('This file is animated. Only the first frame was converted.');
  }
  if (source.profile !== null && !convertToSrgb(opened, source.profile)) {
    warnings.push('Chameleon couldn’t read the color profile, so colors may shift slightly.');
  }
  if (options.keepMetadata && exif === null) {
    warnings.push('No photo details were kept. Only JPG to JPG can keep them.');
  }

  const size = outputSize(opened, options.resize);
  checkPixels(size, limits, 'result-too-large', 'The new size would have');
  const output = OUTPUTS[options.format];
  if (Math.max(size.width, size.height) > output.maxSide) {
    throw new Failure(
      'result-too-large',
      `${output.label} pictures can be at most ${String(output.maxSide)} pixels on a side. Make it smaller, or pick another format.`,
    );
  }

  const preview = source.format === 'heic' ? await makePreview(codecs, opened) : null;
  report('adjusting', 0);
  if (options.format === 'jpg' && hasTransparency(opened)) {
    flattenOnWhite(opened);
    warnings.push('JPG has no transparency, so see-through areas are now white.');
  }
  const render = (target: Size): Raster => {
    const resized = codecs.resize(opened, target);
    // At the same size these are the original pixels, and shrinking starts from those again.
    const raster =
      resized === opened && canShrink(options) ? { ...opened, data: opened.data.slice() } : resized;
    adjust(raster, options);
    return raster;
  };
  const encode = async (raster: Raster, quality: number, isSample = false) => {
    const hasLimit = options.targetBytes !== null;
    const encoded = await codecs.encode(options.format, raster, quality, {
      evenSteps: hasLimit,
      // Tiles stand in for a large picture, so they are encoded like one.
      quick: (isLarge(raster) || isSample) && (!hasLimit || quality >= QUICK_UNDER_LIMIT),
    });
    return exif === null || isSample ? encoded : insertExif(encoded, exif);
  };
  const sample = (target: Size): Raster => {
    const tiles = patchwork(codecs, opened, target);
    adjust(tiles, options);
    return tiles;
  };
  const saved = await save(
    size,
    options,
    { render, sample, encode, extra: exif?.length ?? 0 },
    report,
  );
  if (saved.size !== size) {
    warnings.push(
      `Resized from ${dimensions(size)} to ${dimensions(saved.size)} to reach ${kilobytes(options.targetBytes ?? 0)}.`,
    );
  }

  report('checking', 0);
  await check(codecs, options, saved);
  return {
    ok: true,
    blob: new Blob([new Uint8Array(saved.bytes)], { type: output.mime }),
    format: options.format,
    ...saved.size,
    quality: output.hasQuality ? saved.quality : null,
    warnings,
    preview,
  };
}

interface Saved extends Attempt {
  size: Size;
}

interface Steps {
  /** The finished picture at a size. */
  render: (size: Size) => Raster;
  /** A small stand-in for it, to estimate file sizes with. */
  sample: (size: Size) => Raster;
  encode: (raster: Raster, quality: number, isSample?: boolean) => Promise<Uint8Array>;
  /** Bytes of kept metadata, which samples don't have. */
  extra: number;
}

async function save(
  size: Size,
  options: ImageOptions,
  { render, sample, encode, extra }: Steps,
  report: Report,
): Promise<Saved> {
  const { targetBytes, quality } = options;
  const allowShrink = canShrink(options);
  const { hasQuality } = OUTPUTS[options.format];
  if (targetBytes === null) {
    const full = render(size);
    report('saving', 0);
    return { bytes: await encode(full, quality), quality, size };
  }

  let tries = 0;
  const attempt = async (raster: Raster, q: number, isSample = false) => {
    const bytes = await encode(raster, q, isSample);
    tries++;
    // How many tries it takes isn't known up front, so this slows down as it goes.
    report('saving', tries / (tries + 3));
    return bytes;
  };
  const range = {
    min: allowShrink ? LOWEST_QUALITY_WITH_SHRINKING : LOWEST_QUALITY,
    max: options.format === 'avif' ? 95 : 100,
  };
  const unreachable = (smallest: number) =>
    new Failure(
      'target-unreachable',
      allowShrink
        ? `This picture can’t get under ${kilobytes(targetBytes)}, even at a much smaller size. Raise the limit.`
        : `Can’t reach ${kilobytes(targetBytes)} at ${dimensions(size)} pixels: the smallest is ${kilobytes(smallest)}. ${
            options.sizing === 'preset'
              ? 'Raise the limit or pick another format.'
              : 'Allow smaller dimensions, or raise the limit.'
          }`,
    );

  if (hasQuality && isLarge(size)) {
    report('saving', 0);
    const fitted = await fitLarge({
      size,
      limit: targetBytes,
      range,
      allowShrink,
      extra,
      render,
      sample,
      encode: attempt,
    });
    if (fitted.best === null) throw unreachable(fitted.smallest);
    return fitted.best;
  }

  const full = render(size);
  report('saving', 0);
  const fit = async (raster: Raster) => {
    if (hasQuality) return fitQuality((q) => attempt(raster, q), targetBytes, range);
    const bytes = await attempt(raster, 100);
    const best = bytes.length <= targetBytes ? { bytes, quality: 100 } : null;
    return { best, smallest: bytes.length };
  };

  const first = await fit(full);
  if (first.best !== null) return { ...first.best, size };
  if (!allowShrink) throw unreachable(first.smallest);

  let tooBig = 1;
  let best: Saved | null = null;
  let scale = nextScale(1, first.smallest, targetBytes);
  for (let round = 0; round < 10; round++) {
    const smaller = scaleSize(size, scale);
    const { best: fitted, smallest } = await fit(render(smaller));
    if (fitted === null) {
      tooBig = scale;
      if (Math.max(smaller.width, smaller.height) <= 8) break;
    } else if (best === null || fitted.bytes.length > best.bytes.length) {
      best = { ...fitted, size: smaller };
    }
    // Quality already fills the space up to the limit. PNG has to do that with its dimensions.
    if (best !== null && (hasQuality || best.bytes.length >= targetBytes * 0.92)) break;
    const guess = nextScale(scale, smallest, targetBytes);
    scale = guess < tooBig ? guess : (scale + tooBig) / 2;
  }
  if (best === null) throw unreachable(first.smallest);
  return best;
}

/** File size grows roughly with the number of pixels, so the scale goes with its square root. */
function nextScale(scale: number, size: number, limit: number): number {
  return scale * Math.sqrt(limit / size) * 0.97;
}

/** Opens the finished file again. A file that fails this is never offered for download. */
async function check(codecs: Codecs, options: ImageOptions, saved: Saved): Promise<void> {
  const failure = new Failure(
    'check-failed',
    'The new file didn’t pass its check, so it was thrown away. Please report this.',
  );
  if (options.targetBytes !== null && saved.bytes.length > options.targetBytes) throw failure;
  try {
    const bytes = new Uint8Array(saved.bytes);
    const { format } = inspect(bytes);
    const { raster } = await codecs.decode(format, bytes);
    const matches =
      format === options.format &&
      raster.width === saved.size.width &&
      raster.height === saved.size.height;
    if (matches) return;
  } catch (error) {
    if (error instanceof Failure && error.code === 'out-of-memory') throw error;
  }
  throw failure;
}

function exifToKeep(
  format: InputFormat,
  options: ImageOptions,
  bytes: Uint8Array,
): Uint8Array | null {
  const canKeep = options.keepMetadata && format === 'jpg' && options.format === 'jpg';
  return canKeep ? copyExif(bytes) : null;
}

async function makePreview(codecs: Codecs, raster: Raster): Promise<Blob> {
  const scale = Math.min(1, PREVIEW_SIDE / Math.max(raster.width, raster.height));
  const small = codecs.resize(raster, scaleSize(raster, scale));
  const bytes = await codecs.encode('jpg', small, 80);
  return new Blob([new Uint8Array(bytes)], { type: OUTPUTS.jpg.mime });
}

function checkPixels(
  { width, height }: Size,
  limits: Limits,
  code: 'too-large' | 'result-too-large',
  subject: string,
): void {
  if (width * height <= limits.pixels) return;
  const millions = (n: number) => String(Math.round(n / 1e6));
  throw new Failure(
    code,
    `${subject} ${millions(width * height)} million pixels. This device can handle ${millions(limits.pixels)} million.`,
  );
}

function canShrink({ sizing, allowShrink }: ImageOptions): boolean {
  return sizing === 'free' && allowShrink;
}

function dimensions({ width, height }: Size): string {
  return `${String(width)}x${String(height)}`;
}

function kilobytes(bytes: number): string {
  return `${String(Math.ceil(bytes / 1000))} KB`;
}
