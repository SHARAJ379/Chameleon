import { createRaster, type Raster } from './raster.ts';

/** Walks the blocks of a GIF. Reading past the end throws a RangeError, like a damaged file. */
function* frames(view: DataView): Generator<{ at: number; transparent: number | null }> {
  let at = 13 + tableSize(view.getUint8(10));
  let transparent: number | null = null;
  for (;;) {
    const block = view.getUint8(at);
    if (block === 0x3b) return;
    if (block === 0x21) {
      if (view.getUint8(at + 1) === 0xf9) {
        transparent = (view.getUint8(at + 3) & 1) === 1 ? view.getUint8(at + 6) : null;
      }
      at = skipSubBlocks(view, at + 2);
    } else if (block === 0x2c) {
      yield { at, transparent };
      transparent = null;
      at = skipSubBlocks(view, at + 11 + tableSize(view.getUint8(at + 9)));
    } else {
      throw new RangeError('unknown GIF block');
    }
  }
}

export function isAnimatedGif(bytes: Uint8Array): boolean {
  try {
    const found = frames(viewOf(bytes));
    found.next();
    return found.next().done !== true;
  } catch {
    // Damage after the first frame doesn't matter, because only that one is used.
    return false;
  }
}

/** Decodes the first frame, placed on a transparent canvas of the full size. */
export function decodeGif(bytes: Uint8Array): Raster {
  const view = viewOf(bytes);
  const raster = createRaster(view.getUint16(6, true), view.getUint16(8, true));
  const first = frames(view).next();
  if (first.done === true) throw new RangeError('no image');
  const { at, transparent } = first.value;

  const left = view.getUint16(at + 1, true);
  const top = view.getUint16(at + 3, true);
  const width = view.getUint16(at + 5, true);
  const height = view.getUint16(at + 7, true);
  const flags = view.getUint8(at + 9);
  const localSize = tableSize(flags);
  const palette = localSize > 0 ? at + 10 : 13;
  const colors = (localSize > 0 ? localSize : tableSize(view.getUint8(10))) / 3;
  const indexes = readLzw(view, at + 10 + localSize, width * height);

  const rows = (flags & 0x40) === 0 ? null : interlacedRows(height);
  for (let i = 0; i < indexes.length; i++) {
    const index = indexes[i] ?? 0;
    if (index === transparent || index >= colors) continue;
    const row = Math.floor(i / width);
    const x = left + (i % width);
    const y = top + (rows?.[row] ?? row);
    if (x >= raster.width || y >= raster.height) continue;
    const out = (y * raster.width + x) * 4;
    for (let c = 0; c < 3; c++) raster.data[out + c] = view.getUint8(palette + index * 3 + c);
    raster.data[out + 3] = 255;
  }
  return raster;
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** Bytes in the color table that these flags describe, or 0 when there is none. */
function tableSize(flags: number): number {
  return (flags & 0x80) === 0 ? 0 : 3 * 2 ** ((flags & 7) + 1);
}

function skipSubBlocks(view: DataView, start: number): number {
  let at = start;
  for (let size = view.getUint8(at); size !== 0; size = view.getUint8(at)) at += size + 1;
  return at + 1;
}

function interlacedRows(height: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ] as const) {
    for (let y = start; y < height; y += step) rows.push(y);
  }
  return rows;
}

function readLzw(view: DataView, start: number, length: number): Uint8Array {
  const minSize = view.getUint8(start);
  if (minSize < 1 || minSize > 11) throw new RangeError('bad LZW code size');
  const clear = 1 << minSize;
  const end = clear + 1;
  const prefix = new Uint16Array(4096);
  const suffix = new Uint8Array(4096);
  const lengths = new Uint16Array(4096).fill(1);
  for (let i = 0; i < clear; i++) suffix[i] = i;

  const out = new Uint8Array(length);
  let written = 0;
  let size = minSize + 1;
  let next = end + 1;
  let previous = -1;

  let at = start + 1;
  let left = 0;
  let buffer = 0;
  let bits = 0;
  while (written < length) {
    while (bits < size) {
      if (left === 0) {
        left = view.getUint8(at++);
        if (left === 0) throw new RangeError('image data ends early');
      }
      buffer |= view.getUint8(at++) << bits;
      bits += 8;
      left--;
    }
    const code = buffer & ((1 << size) - 1);
    buffer >>>= size;
    bits -= size;

    if (code === clear) {
      size = minSize + 1;
      next = end + 1;
      previous = -1;
      continue;
    }
    if (code === end) throw new RangeError('image data ends early');
    if (code > next || (code === next && previous === -1)) throw new RangeError('bad LZW code');

    // A code that isn't in the table yet is the previous text plus its own first character.
    const known = code < next ? code : previous;
    const count = lengths[known] ?? 1;
    let cursor = known;
    for (let i = count - 1; i >= 0; i--) {
      if (written + i < length) out[written + i] = suffix[cursor] ?? 0;
      cursor = i > 0 ? (prefix[cursor] ?? 0) : cursor;
    }
    const firstChar = suffix[cursor] ?? 0;
    written += count;
    if (known !== code && written < length) out[written] = firstChar;
    if (known !== code) written++;

    if (previous !== -1 && next < 4096) {
      prefix[next] = previous;
      suffix[next] = firstChar;
      lengths[next] = (lengths[previous] ?? 1) + 1;
      next++;
      if (next === 1 << size && size < 12) size++;
    }
    previous = code;
  }
  return out;
}
