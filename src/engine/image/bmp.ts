import { Failure } from '../types.ts';
import { createRaster, type Raster } from './raster.ts';

const RLE8 = 1;
const RLE4 = 2;
const BITFIELDS = 3;
const ALPHA_BITFIELDS = 6;

/** Decodes a BMP. Reading past the end throws a RangeError, which the caller reports as damage. */
export function decodeBmp(bytes: Uint8Array): Raster {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pixelStart = view.getUint32(10, true);
  const headerSize = view.getUint32(14, true);
  const isCore = headerSize === 12;
  const width = isCore ? view.getUint16(18, true) : view.getInt32(18, true);
  const signedHeight = isCore ? view.getUint16(20, true) : view.getInt32(22, true);
  const height = Math.abs(signedHeight);
  const depth = view.getUint16(isCore ? 24 : 28, true);
  const compression = isCore ? 0 : view.getUint32(30, true);
  if (width <= 0 || height === 0) throw new RangeError('empty image');

  const raster = createRaster(width, height);
  const pixels = new DataView(raster.data.buffer);
  const rowOffset = (row: number) => (signedHeight < 0 ? row : height - 1 - row) * width * 4;

  if (depth <= 8) {
    const used = isCore ? 0 : view.getUint32(46, true);
    const entrySize = isCore ? 3 : 4;
    const paletteStart = 14 + headerSize;
    const count = Math.min(used === 0 ? 1 << depth : used, 256);
    // RGBA, written big-endian. Indexes outside the palette are black.
    const palette = new Uint32Array(256).fill(0xff);
    for (let i = 0; i < count; i++) {
      const at = paletteStart + i * entrySize;
      palette[i] =
        ((view.getUint8(at + 2) << 24) |
          (view.getUint8(at + 1) << 16) |
          (view.getUint8(at) << 8) |
          0xff) >>>
        0;
    }
    const put = (x: number, row: number, index: number) => {
      pixels.setUint32(rowOffset(row) + x * 4, palette[index] ?? 0xff);
    };

    if (compression === RLE8 || compression === RLE4) {
      for (let row = 0; row < height; row++) for (let x = 0; x < width; x++) put(x, row, 0);
      readRunLength(view, pixelStart, compression === RLE4, width, height, put);
      return raster;
    }
    if (compression !== 0 || ![1, 2, 4, 8].includes(depth)) throw unsupported();
    const stride = Math.ceil((width * depth) / 32) * 4;
    const mask = (1 << depth) - 1;
    for (let row = 0; row < height; row++) {
      for (let x = 0; x < width; x++) {
        const bit = x * depth;
        const byte = view.getUint8(pixelStart + row * stride + (bit >> 3));
        put(x, row, (byte >> (8 - depth - (bit & 7))) & mask);
      }
    }
    return raster;
  }

  if (![16, 24, 32].includes(depth)) throw unsupported();
  const hasMasks = compression === BITFIELDS || compression === ALPHA_BITFIELDS;
  if (compression !== 0 && !hasMasks) throw unsupported();
  const [red, green, blue, alpha] = channelMasks(view, depth, headerSize, hasMasks, compression);
  const size = depth / 8;
  const stride = Math.ceil((width * depth) / 32) * 4;
  for (let row = 0; row < height; row++) {
    let out = rowOffset(row);
    for (let x = 0; x < width; x++, out += 4) {
      const at = pixelStart + row * stride + x * size;
      const value =
        size === 2
          ? view.getUint16(at, true)
          : size === 3
            ? view.getUint16(at, true) | (view.getUint8(at + 2) << 16)
            : view.getUint32(at, true);
      raster.data[out] = channel(value, red);
      raster.data[out + 1] = channel(value, green);
      raster.data[out + 2] = channel(value, blue);
      raster.data[out + 3] = alpha === 0 ? 255 : channel(value, alpha);
    }
  }
  return raster;
}

function channelMasks(
  view: DataView,
  depth: number,
  headerSize: number,
  hasMasks: boolean,
  compression: number,
): [number, number, number, number] {
  if (!hasMasks) return depth === 16 ? [0x7c00, 0x3e0, 0x1f, 0] : [0xff0000, 0xff00, 0xff, 0];
  const hasAlpha = headerSize >= 56 || compression === ALPHA_BITFIELDS;
  return [
    view.getUint32(54, true),
    view.getUint32(58, true),
    view.getUint32(62, true),
    hasAlpha ? view.getUint32(66, true) : 0,
  ];
}

/** Reads the bits under the mask and scales them to 0..255. */
function channel(value: number, mask: number): number {
  if (mask === 0) return 0;
  const shift = 31 - Math.clz32(mask & -mask);
  return (((value & mask) >>> shift) / (mask >>> shift)) * 255;
}

function readRunLength(
  view: DataView,
  start: number,
  isRle4: boolean,
  width: number,
  height: number,
  put: (x: number, row: number, index: number) => void,
): void {
  let at = start;
  let x = 0;
  let row = 0;
  const next = () => view.getUint8(at++);
  const draw = (index: number) => {
    if (x < width && row < height) put(x, row, index);
    x++;
  };
  while (row < height) {
    const count = next();
    const value = next();
    if (count > 0) {
      for (let i = 0; i < count; i++) {
        draw(isRle4 ? (i % 2 === 0 ? value >> 4 : value & 15) : value);
      }
    } else if (value === 0) {
      x = 0;
      row++;
    } else if (value === 1) {
      return;
    } else if (value === 2) {
      x += next();
      row += next();
    } else {
      const from = at;
      for (let i = 0; i < value; i++) {
        const byte = view.getUint8(from + (isRle4 ? i >> 1 : i));
        draw(isRle4 ? (i % 2 === 0 ? byte >> 4 : byte & 15) : byte);
      }
      const length = isRle4 ? Math.ceil(value / 2) : value;
      at = from + length + (length % 2);
    }
  }
}

function unsupported(): Failure {
  return new Failure('unsupported', 'This BMP uses a rare compression that Chameleon can’t open.');
}
