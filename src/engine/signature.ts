/*
 * Turns a picture of a signature, on paper or drawn on screen, into dark ink on a transparent
 * background. It only reads and writes pixels, so it runs the same in a worker and in tests.
 */

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Ink {
  /** Red, green and blue of the ink. */
  color: readonly [number, number, number];
}

const BLACK: Ink = { color: [17, 17, 17] };
const PADDING = 0.08;

/** The paper's brightness: the most common bright level, so shadows and the ink don't skew it. */
function paperLevel(light: Uint8Array): number {
  const bins = new Uint32Array(256);
  for (const value of light) bins[value] = (bins[value] ?? 0) + 1;
  // Brightest of the commonest levels: look at the top half of the range.
  let best = 255;
  let most = -1;
  for (let level = 128; level < 256; level++) {
    const count = (bins[level - 1] ?? 0) + (bins[level] ?? 0) + (bins[level + 1] ?? 0);
    if (count > most) {
      most = count;
      best = level;
    }
  }
  return best;
}

/**
 * Darkness against the paper becomes opacity. Paper and light shadows go fully clear, and the
 * ink keeps its soft edges instead of getting jagged ones.
 */
export function cleanSignature(input: Pixels, ink: Ink = BLACK): Pixels | null {
  const { data, width, height } = input;
  const count = width * height;
  const light = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const alpha = (data[i * 4 + 3] ?? 255) / 255;
    // Transparent pixels count as paper.
    const gray =
      0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0);
    light[i] = Math.round(gray * alpha + 255 * (1 - alpha));
  }
  const paper = paperLevel(light);
  // Ink is much darker than paper. Anything within this of the paper is shadow or noise.
  const floor = paper * 0.82;
  const ceiling = paper * 0.35;
  const alphas = new Uint8Array(count);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = light[y * width + x] ?? 255;
      const strength = Math.min(1, Math.max(0, (floor - value) / (floor - ceiling)));
      const alpha = Math.round(strength * 255);
      alphas[y * width + x] = alpha;
      if (alpha > 40) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) return null;

  const padX = Math.ceil((right - left + 1) * PADDING);
  const padY = Math.ceil((bottom - top + 1) * PADDING);
  const outW = right - left + 1 + padX * 2;
  const outH = bottom - top + 1 + padY * 2;
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const at = ((y - top + padY) * outW + (x - left + padX)) * 4;
      out[at] = ink.color[0];
      out[at + 1] = ink.color[1];
      out[at + 2] = ink.color[2];
      out[at + 3] = alphas[y * width + x] ?? 0;
    }
  }
  return { data: out, width: outW, height: outH };
}

/** The signature on white, at a shape, for forms that want a plain picture. */
export function onWhite(signature: Pixels, aspect: number): Pixels {
  const wide = signature.width / signature.height;
  // The signature fills 80% of the shorter fit, so it has room around it.
  const width = Math.ceil(
    wide > aspect ? signature.width / 0.8 : (signature.height * aspect) / 0.8,
  );
  const height = Math.ceil(width / aspect);
  const out = new Uint8ClampedArray(width * height * 4).fill(255);
  const dx = Math.floor((width - signature.width) / 2);
  const dy = Math.floor((height - signature.height) / 2);
  for (let y = 0; y < signature.height; y++) {
    for (let x = 0; x < signature.width; x++) {
      const from = (y * signature.width + x) * 4;
      const to = ((y + dy) * width + x + dx) * 4;
      const a = (signature.data[from + 3] ?? 0) / 255;
      for (let c = 0; c < 3; c++) {
        out[to + c] = Math.round((signature.data[from + c] ?? 0) * a + 255 * (1 - a));
      }
    }
  }
  return { data: out, width, height };
}
