import type { ImageOptions, Resize } from '../types.ts';

/** 8-bit RGBA pixels in sRGB, not premultiplied. */
export interface Raster {
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export function createRaster(width: number, height: number): Raster {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

/** Quarter turns, anti-clockwise, or a flip that swaps top and bottom, or left and right. */
export type Turn = { quarters: number } | { flip: 'rows' | 'columns' };

/** Turns and flips a picture, in one pass however many there are. */
export function orient(raster: Raster, turns: readonly Turn[]): Raster {
  let { width, height } = raster;
  // Where the new picture is read from in the old one: its first pixel, and the steps to the next.
  let first = 0;
  let across = 1;
  let down = width;
  for (const turn of turns) {
    if ('flip' in turn) {
      if (turn.flip === 'rows') {
        first += down * (height - 1);
        down = -down;
      } else {
        first += across * (width - 1);
        across = -across;
      }
      continue;
    }
    for (let quarter = 0; quarter < turn.quarters; quarter++) {
      // The right edge becomes the top one.
      first += across * (width - 1);
      [across, down] = [down, -across];
      [width, height] = [height, width];
    }
  }
  if (first === 0 && across === 1) return raster;

  const turned = createRaster(width, height);
  const from = new Uint32Array(raster.data.buffer, raster.data.byteOffset);
  const to = new Uint32Array(turned.data.buffer);
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0, pixel = first + y * down; x < width; x++, pixel += across) {
      to[at++] = from[pixel] ?? 0;
    }
  }
  return turned;
}

export function outputSize(source: Size, resize: Resize): Size {
  if (resize.mode === 'none') return { width: source.width, height: source.height };
  if (resize.mode === 'percent') return scaleSize(source, resize.percent / 100);

  const { width, height, stretch } = resize;
  if (width !== null && height !== null && stretch) return { width, height };
  const scale = Math.min(
    width === null ? Infinity : width / source.width,
    height === null ? Infinity : height / source.height,
  );
  return scaleSize(source, Number.isFinite(scale) ? scale : 1);
}

export function scaleSize({ width, height }: Size, scale: number): Size {
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function hasTransparency({ data }: Raster): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
  return false;
}

/** Puts the image on white, in place. JPG has no transparency. */
export function flattenOnWhite({ data }: Raster): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = (data[i + 3] ?? 255) / 255;
    if (alpha === 1) continue;
    for (let c = i; c < i + 3; c++) data[c] = (data[c] ?? 0) * alpha + 255 * (1 - alpha);
    data[i + 3] = 255;
  }
}

/** Brightness and contrast, then color, in place. */
export function adjust(
  raster: Raster,
  { color, brightness, contrast }: Pick<ImageOptions, 'color' | 'brightness' | 'contrast'>,
): void {
  const { data } = raster;
  if (brightness !== 0 || contrast !== 0) {
    const curve = toneCurve(brightness, contrast);
    for (let i = 0; i < data.length; i += 4) {
      for (let c = i; c < i + 3; c++) data[c] = curve[data[c] ?? 0] ?? 0;
    }
  }
  if (color === 'original') return;

  for (let i = 0; i < data.length; i += 4) {
    const gray =
      0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
    data[i] = data[i + 1] = data[i + 2] = gray;
  }
  if (color === 'grayscale') return;

  const threshold = otsuThreshold(raster);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = (data[i] ?? 0) > threshold ? 255 : 0;
  }
}

function toneCurve(brightness: number, contrast: number): Uint8ClampedArray {
  const offset = brightness * 1.27;
  const slope = contrast < 0 ? 1 + contrast / 100 : 1 + (contrast / 100) * 3;
  return Uint8ClampedArray.from({ length: 256 }, (_, v) => (v + offset - 127.5) * slope + 127.5);
}

/** Picks the cut between dark and light that best separates the two, so ink stays on its paper. */
function otsuThreshold({ data }: Raster): number {
  const histogram = new Float64Array(256);
  let total = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const gray = data[i] ?? 0;
    histogram[gray] = (histogram[gray] ?? 0) + 1;
    total++;
    sum += gray;
  }

  let best = 127;
  let bestSpread = 0;
  let darkCount = 0;
  let darkSum = 0;
  for (let cut = 0; cut < 255; cut++) {
    darkCount += histogram[cut] ?? 0;
    darkSum += cut * (histogram[cut] ?? 0);
    const lightCount = total - darkCount;
    if (darkCount === 0 || lightCount === 0) continue;
    const gap = darkSum / darkCount - (sum - darkSum) / lightCount;
    const spread = darkCount * lightCount * gap * gap;
    if (spread > bestSpread) {
      bestSpread = spread;
      best = cut;
    }
  }
  return best;
}
