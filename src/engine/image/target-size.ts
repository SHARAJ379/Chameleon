/** `Bytes` is only a length when the size of a file is estimated. */
export interface Attempt<Bytes extends Sized = Uint8Array> {
  bytes: Bytes;
  quality: number;
}

interface Sized {
  length: number;
}

export interface Range {
  min: number;
  max: number;
}

/** Close enough to the limit to stop early. */
const GOOD_ENOUGH = 0.95;

/**
 * Finds a quality whose output just fits in `limit`. Encoding is slow, so it guesses from the sizes
 * seen so far, and falls back to halving the range when the guesses don't settle.
 */
export async function fitQuality<Bytes extends Sized>(
  encode: (quality: number) => Promise<Bytes>,
  limit: number,
  { min, max }: Range,
): Promise<{ best: Attempt<Bytes> | null; smallest: number }> {
  let under: Attempt<Bytes> | null = null;
  let over: { size: number; quality: number } | null = null;
  let smallest = Infinity;
  let quality = Math.min(max, Math.max(min, 75));

  for (let tries = 0; ; tries++) {
    const bytes = await encode(quality);
    smallest = Math.min(smallest, bytes.length);
    if (bytes.length <= limit) under = { bytes, quality };
    else over = { size: bytes.length, quality };

    if (under === null) {
      if (quality === min) break;
      // Far off means it may be impossible, so find that out right away.
      quality = bytes.length > limit * 2 ? min : Math.max(min, quality - 20);
    } else if (under.bytes.length >= limit * GOOD_ENOUGH) {
      break;
    } else if (over === null) {
      if (quality === max) break;
      quality = max;
    } else {
      const gap = over.quality - under.quality;
      if (gap <= 1) break;
      const span = Math.log(over.size / under.bytes.length);
      const share = tries < 5 ? Math.log((limit * 0.98) / under.bytes.length) / span : 0.5;
      quality = under.quality + Math.min(gap - 1, Math.max(1, Math.round(gap * share)));
    }
  }
  return { best: under, smallest };
}
