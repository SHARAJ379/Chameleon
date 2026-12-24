import type { Codecs } from './codecs.ts';
import { createRaster, scaleSize, type Raster, type Size } from './raster.ts';
import { fitQuality, type Attempt, type Range } from './target-size.ts';

/** Above this many pixels, encoding takes seconds on a phone. */
const LARGE = 2_000_000;
export const isLarge = ({ width, height }: Size) => width * height > LARGE;

/** Encodes at the real size, unless the limit is still far off. */
const ENOUGH = 3;
/** The part of the limit that is used well enough to stop, and to stop after so many encodes. */
const GOOD_ENOUGH = 0.95;
const FAIR = 0.85;
/** The part that is aimed for. Estimates can be a little off, and over the limit is a wasted try. */
const AIM = 0.98;
/** Estimates can be a third too high, and dimensions are never given up for a wrong guess. */
const CLEARLY_OVER = 1.5;
/** At the lowest quality, a size that uses this much of the limit is as large as it can be. */
const ROOMY = 0.9;

/** Two scales this close look the same, so there is nothing to find between them. */
const CLOSE = 1.04;

const TILE = 128;
const SAMPLE_PIXELS = 800_000;

/**
 * Small tiles from all over the picture, side by side, scaled as they would be for `target`. They
 * keep the grain of the full picture, so they predict its file size. A shrunken copy doesn't: it
 * can be off by three times.
 */
export function patchwork(codecs: Codecs, source: Raster, target: Size): Raster {
  const from = {
    width: Math.min(source.width, Math.round((TILE * source.width) / target.width)),
    height: Math.min(source.height, Math.round((TILE * source.height) / target.height)),
  };
  const count = SAMPLE_PIXELS / TILE ** 2;
  const fit = (wanted: number, side: number, tile: number) =>
    Math.max(1, Math.min(Math.floor(side / tile), Math.round(wanted)));
  const wanted = Math.sqrt((count * target.width) / target.height);
  // Long, narrow pictures have room for only a few tiles one way, and get more the other way.
  const rows = fit(count / fit(wanted, source.width, from.width), source.height, from.height);
  const columns = fit(count / rows, source.width, from.width);

  const out = createRaster(columns * TILE, rows * TILE);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const left = Math.floor(((column + 0.5) * source.width) / columns - from.width / 2);
      const top = Math.floor(((row + 0.5) * source.height) / rows - from.height / 2);
      const tile = createRaster(from.width, from.height);
      copy(source, left, top, tile, 0, 0, tile);
      const scaled = codecs.resize(tile, { width: TILE, height: TILE });
      copy(scaled, 0, 0, out, column * TILE, row * TILE, scaled);
    }
  }
  return out;
}

function copy(
  from: Raster,
  fromX: number,
  fromY: number,
  to: Raster,
  toX: number,
  toY: number,
  { width, height }: Size,
): void {
  for (let y = 0; y < height; y++) {
    const start = ((fromY + y) * from.width + fromX) * 4;
    to.data.set(from.data.subarray(start, start + width * 4), ((toY + y) * to.width + toX) * 4);
  }
}

interface Work {
  size: Size;
  limit: number;
  range: Range;
  allowShrink: boolean;
  /** Bytes that every real file carries besides the picture. Samples don't have them. */
  extra: number;
  /** The finished picture at a size. */
  render: (size: Size) => Raster;
  /** A patchwork of the finished picture at a size. */
  sample: (size: Size) => Raster;
  encode: (raster: Raster, quality: number, isSample: boolean) => Promise<Uint8Array>;
}

/** One size that is being considered. */
interface Candidate {
  size: Size;
  scale: number;
  /** The file size at a quality: estimated for a large picture, real for others. */
  predict: (quality: number) => Promise<number>;
  /** Encodes the real picture. */
  make: (quality: number) => Promise<Uint8Array>;
}

export interface Fitted extends Attempt {
  size: Size;
}

/**
 * Like `fitQuality`, with smaller dimensions if they're needed and allowed, for pictures that are
 * slow to encode. The search happens on a patchwork, and the real picture confirms it. Each real
 * encode also shows how far off the estimates were, so the next one lands closer.
 */
export async function fitLarge(work: Work): Promise<{ best: Fitted | null; smallest: number }> {
  const { limit, range, allowShrink, extra } = work;
  /** How much larger real files are than their estimates. */
  let correction = 1;
  let made = 0;
  let smallest = Infinity;

  const consider = (scale: number): Candidate => {
    const size = scale === 1 ? work.size : scaleSize(work.size, scale);
    let full: Raster | null = null;
    const make = remember(async (quality) => {
      const bytes = await work.encode((full ??= work.render(size)), quality, false);
      smallest = Math.min(smallest, bytes.length);
      return bytes;
    });
    if (!isLarge(size)) {
      return { size, scale, make, predict: async (quality) => (await make(quality)).length };
    }
    const tiles = work.sample(size);
    const share = (size.width * size.height) / (tiles.width * tiles.height);
    const estimate = remember((quality) => work.encode(tiles, quality, true));
    return {
      size,
      scale,
      make: async (quality) => {
        const bytes = await make(quality);
        made++;
        correction = (bytes.length - extra) / ((await estimate(quality)).length * share);
        return bytes;
      },
      predict: async (quality) => (await estimate(quality)).length * share * correction + extra,
    };
  };

  /** Whether the dimensions could be larger. Only known once the estimates are corrected. */
  const isRoomy = async ({ scale, predict }: Candidate) =>
    scale < 1 && made < ENOUGH && (await predict(range.min)) < limit * ROOMY;

  /** The best quality at this size. */
  const fill = async (candidate: Candidate): Promise<Attempt | null> => {
    if (!isLarge(candidate.size)) return (await fitQuality(candidate.make, limit, range)).best;
    const predict = async (quality: number) => ({ length: await candidate.predict(quality) });
    let under: Attempt | null = null;
    let { min, max } = range;
    while (min <= max) {
      const guess = (await fitQuality(predict, limit * AIM, { min, max })).best;
      // Going by the corrected estimates, nothing better fits, or nothing that anyone would see.
      if (under !== null && (guess === null || guess.quality < under.quality + 2)) break;
      const quality = guess?.quality ?? min;
      const bytes = await candidate.make(quality);
      if (bytes.length > limit) {
        max = quality - 1;
      } else {
        under = { bytes, quality };
        min = quality + 1;
      }
      const used = under === null ? 0 : under.bytes.length / limit;
      if (used >= (made < ENOUGH ? GOOD_ENOUGH : FAIR)) break;
      if (under !== null && (await isRoomy(candidate))) break;
    }
    return under;
  };

  const whole = consider(1);
  const isHopeless = allowShrink && (await whole.predict(range.min)) > limit * CLEARLY_OVER;
  let best: Fitted | null = null;
  let tooBig: Candidate = whole;
  let candidate: Candidate | null = isHopeless
    ? await shrink(tooBig, null, consider, range.min, limit)
    : whole;
  while (candidate !== null) {
    const found = await fill(candidate);
    if (found === null) tooBig = candidate;
    else best = { ...found, size: candidate.size };
    const isSettled = found === null ? best !== null : !(await isRoomy(candidate));
    if (!allowShrink || isSettled) break;
    candidate = await shrink(tooBig, found === null ? null : candidate, consider, range.min, limit);
  }
  return { best, smallest };
}

/**
 * Finds the largest size that fits at the lowest quality, between one that doesn't fit and one that
 * does, if any is known.
 */
async function shrink(
  tooBig: Candidate,
  fitting: Candidate | null,
  consider: (scale: number) => Candidate,
  quality: number,
  limit: number,
): Promise<Candidate | null> {
  /** File sizes grow more slowly than the number of pixels, because larger pictures are smoother. */
  let power = 1.5;
  let under = fitting;
  let over = tooBig.scale;
  let last = under ?? tooBig;
  let length = await last.predict(quality);
  for (let round = 0; round < 10; round++) {
    const wanted = (limit * (1 + ROOMY)) / 2;
    let scale = last.scale * (wanted / length) ** (1 / power);
    const floor = under?.scale ?? 0;
    if (scale >= over || scale <= floor) scale = (over + floor) / 2;
    const next = consider(scale);
    const nextLength = await next.predict(quality);
    const measured = Math.log(nextLength / length) / Math.log(scale / last.scale);
    if (Number.isFinite(measured)) power = Math.min(8, Math.max(1, measured));
    last = next;
    length = nextLength;
    if (length > limit) {
      over = scale;
      if (Math.max(next.size.width, next.size.height) <= 8) break;
    } else {
      under = next;
      if (length >= limit * ROOMY) break;
    }
    if (under !== null && over < under.scale * CLOSE) break;
  }
  return under;
}

function remember(encode: (quality: number) => Promise<Uint8Array>) {
  const known = new Map<number, Uint8Array>();
  return async (quality: number): Promise<Uint8Array> => {
    const bytes = known.get(quality) ?? (await encode(quality));
    known.set(quality, bytes);
    return bytes;
  };
}
