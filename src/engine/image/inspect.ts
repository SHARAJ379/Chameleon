import { unzlibSync } from 'fflate';
import { Failure, type InputFormat } from '../types.ts';
import { isAnimatedGif } from './gif.ts';
import type { Turn } from './raster.ts';

/** What the file header says, read without decoding any pixels. */
export interface Inspection {
  format: InputFormat;
  width: number;
  height: number;
  hasMoreFrames: boolean;
  /** An ICC profile, or the one color space that HEIC and AVIF files often name by number. */
  profile: Uint8Array | 'display-p3' | null;
  /** Set when the file is fine but something in it can't be honored. */
  warnings: string[];
}

type Details = Omit<Inspection, 'format'>;

export function detectFormat(bytes: Uint8Array): InputFormat | null {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (starts(0xff, 0xd8, 0xff)) return 'jpg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (ascii(bytes, 0, 4) === 'GIF8') return 'gif';
  if (ascii(bytes, 0, 2) === 'BM') return 'bmp';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const size = Math.min(viewOf(bytes).getUint32(0), 256, bytes.length);
    const brands: string[] = [];
    // Bytes 12 to 15 are a version number, not a brand.
    for (let at = 8; at + 4 <= size; at += 4) if (at !== 12) brands.push(ascii(bytes, at, 4));
    if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif';
    if (brands.some((brand) => /^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(brand))) return 'heic';
  }
  return null;
}

export function inspect(bytes: Uint8Array): Inspection {
  const format = detectFormat(bytes);
  if (format === null) {
    throw new Failure('unsupported', 'This isn’t an image type that Chameleon can open.');
  }
  try {
    const details = READERS[format](bytes);
    if (details.width < 1 || details.height < 1) throw new RangeError('empty image');
    return { format, ...details };
  } catch (error) {
    if (error instanceof Failure) throw error;
    throw damaged();
  }
}

export function damaged(): Failure {
  return new Failure('corrupt', 'This file is damaged or incomplete, so it can’t be opened.');
}

const READERS: Readonly<Record<InputFormat, (bytes: Uint8Array) => Details>> = {
  jpg: inspectJpeg,
  png: inspectPng,
  webp: inspectWebp,
  avif: inspectHeif,
  heic: inspectHeif,
  gif: (bytes) => {
    const view = viewOf(bytes);
    return {
      ...plain(view.getUint16(6, true), view.getUint16(8, true)),
      hasMoreFrames: isAnimatedGif(bytes),
    };
  },
  bmp: (bytes) => {
    const view = viewOf(bytes);
    const isCore = view.getUint32(14, true) === 12;
    return isCore
      ? plain(view.getUint16(18, true), view.getUint16(20, true))
      : plain(view.getInt32(18, true), Math.abs(view.getInt32(22, true)));
  },
};

function plain(width: number, height: number): Details {
  return { width, height, hasMoreFrames: false, profile: null, warnings: [] };
}

interface Segment {
  marker: number;
  /** Where the segment's content starts, after its length. */
  start: number;
  end: number;
}

/** The segments of a JPEG up to its pixel data. */
export function* jpegSegments(bytes: Uint8Array): Generator<Segment> {
  const view = viewOf(bytes);
  let at = 2;
  for (;;) {
    while (view.getUint8(at) === 0xff && view.getUint8(at + 1) === 0xff) at++;
    if (view.getUint8(at) !== 0xff) throw new RangeError('lost the segment boundary');
    const marker = view.getUint8(at + 1);
    if (marker === 0xda || marker === 0xd9) return;
    const end = at + 2 + view.getUint16(at + 2);
    yield { marker, start: at + 4, end };
    at = end;
  }
}

function inspectJpeg(bytes: Uint8Array): Details {
  const view = viewOf(bytes);
  const parts = new Map<number, Uint8Array>();
  let size: { width: number; height: number } | null = null;
  for (const { marker, start, end } of jpegSegments(bytes)) {
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      size = { height: view.getUint16(start + 1), width: view.getUint16(start + 3) };
      if (view.getUint8(start + 5) === 4) {
        throw new Failure(
          'unsupported',
          'This JPG uses CMYK, a color mode for printing that Chameleon can’t open.',
        );
      }
    } else if (marker === 0xe2 && ascii(bytes, start, 11) === 'ICC_PROFILE') {
      parts.set(view.getUint8(start + 12), bytes.subarray(start + 14, end));
    }
  }
  if (size === null) throw new RangeError('no frame header');
  const ordered = [...parts].sort(([a], [b]) => a - b).map(([, part]) => part);
  return { ...plain(size.width, size.height), profile: ordered.length > 0 ? join(ordered) : null };
}

function inspectPng(bytes: Uint8Array): Details {
  const view = viewOf(bytes);
  const details = plain(view.getUint32(16), view.getUint32(20));
  for (let at = 8; ascii(bytes, at + 4, 4) !== 'IDAT';) {
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    const content = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'acTL') details.hasMoreFrames = view.getUint32(at + 8) > 1;
    if (type === 'iCCP') {
      try {
        // A name, a zero, the compression method, then the profile.
        details.profile = unzlibSync(content.subarray(content.indexOf(0) + 2));
      } catch {
        // A broken profile doesn't stop the image from opening.
      }
    }
    at += length + 12;
  }
  return details;
}

interface Chunk {
  type: string;
  content: Uint8Array;
}

/** The chunks of a WebP file, or of one animation frame inside it. */
export function* riffChunks(bytes: Uint8Array, start: number): Generator<Chunk> {
  const view = viewOf(bytes);
  for (let at = start; at + 8 <= bytes.length;) {
    const length = view.getUint32(at + 4, true);
    yield { type: ascii(bytes, at, 4), content: bytes.subarray(at + 8, at + 8 + length) };
    at += 8 + length + (length % 2);
  }
}

function inspectWebp(bytes: Uint8Array): Details {
  let details: Details | null = null;
  let frameCount = 0;
  for (const { type, content } of riffChunks(bytes, 12)) {
    const view = viewOf(content);
    if (type === 'VP8X') details = plain(uint24(view, 4) + 1, uint24(view, 7) + 1);
    if (type === 'ANMF') frameCount++;
    if (type === 'ICCP' && details !== null) details.profile = content;
    if (type === 'VP8 ') {
      details ??= plain(view.getUint16(6, true) & 0x3fff, view.getUint16(8, true) & 0x3fff);
    }
    if (type === 'VP8L') {
      const packed = view.getUint32(1, true);
      details ??= plain((packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1);
    }
  }
  if (details === null) throw new RangeError('no image chunk');
  details.hasMoreFrames = frameCount > 1;
  return details;
}

interface Box {
  type: string;
  start: number;
  end: number;
}

function* boxes(bytes: Uint8Array, from: number, to: number): Generator<Box> {
  const view = viewOf(bytes);
  for (let at = from; at + 8 <= to;) {
    const short = view.getUint32(at);
    const header = short === 1 ? 16 : 8;
    const size = short === 0 ? to - at : short === 1 ? Number(view.getBigUint64(at + 8)) : short;
    if (size < header) throw new RangeError('bad box size');
    yield { type: ascii(bytes, at + 4, 4), start: at + header, end: at + size };
    at += size;
  }
}

function findBox(bytes: Uint8Array, type: string, from: number, to: number): Box {
  for (const box of boxes(bytes, from, to)) if (box.type === type) return box;
  throw new RangeError(`no ${type} box`);
}

/** HEIC and AVIF share a container, with one list of properties for all the pictures in it. */
function heifProperties(bytes: Uint8Array) {
  const meta = findBox(bytes, 'meta', 0, bytes.length);
  const iprp = findBox(bytes, 'iprp', meta.start + 4, meta.end);
  const ipco = findBox(bytes, 'ipco', iprp.start, iprp.end);
  return { meta, iprp, properties: [...boxes(bytes, ipco.start, ipco.end)] };
}

/**
 * The turns and flips that an AVIF asks for, in the order to make them. Only the main picture's
 * count: a thumbnail or a transparency layer has its own.
 */
export function avifTurns(bytes: Uint8Array): Turn[] {
  const view = viewOf(bytes);
  const { meta, iprp, properties } = heifProperties(bytes);
  const main = findBox(bytes, 'pitm', meta.start + 4, meta.end);
  // Newer versions of both boxes have room for more pictures.
  const mainId =
    view.getUint8(main.start) === 0
      ? view.getUint16(main.start + 4)
      : view.getUint32(main.start + 4);

  const turns: Turn[] = [];
  for (const { type, start } of boxes(bytes, iprp.start, iprp.end)) {
    if (type !== 'ipma') continue;
    const idSize = view.getUint8(start) === 0 ? 2 : 4;
    const placeSize = (view.getUint8(start + 3) & 1) === 0 ? 1 : 2;
    let at = start + 8;
    for (let pictures = view.getUint32(start + 4); pictures > 0; pictures--) {
      const id = idSize === 2 ? view.getUint16(at) : view.getUint32(at);
      at += idSize;
      for (let left = view.getUint8(at++); left > 0; left--) {
        // The top bit says whether a reader must know the property. The rest is its place, from 1.
        const place = placeSize === 1 ? view.getUint8(at) & 0x7f : view.getUint16(at) & 0x7fff;
        at += placeSize;
        const property = id === mainId ? properties[place - 1] : undefined;
        if (property === undefined) continue;
        const value = view.getUint8(property.start);
        if (property.type === 'irot') turns.push({ quarters: value & 3 });
        if (property.type === 'imir') turns.push({ flip: (value & 1) === 0 ? 'rows' : 'columns' });
      }
    }
  }
  return turns;
}

function inspectHeif(bytes: Uint8Array): Details {
  const view = viewOf(bytes);
  const details = plain(0, 0);
  for (const { type, start, end } of heifProperties(bytes).properties) {
    if (type === 'ispe') {
      // Thumbnails and tiles have sizes too. The full image is the largest.
      const width = view.getUint32(start + 4);
      const height = view.getUint32(start + 8);
      if (width * height > details.width * details.height) {
        details.width = width;
        details.height = height;
      }
    } else if (type === 'colr') {
      const kind = ascii(bytes, start, 4);
      if (kind === 'prof' || kind === 'rICC') details.profile = bytes.slice(start + 4, end);
      if (kind === 'nclx') {
        if (view.getUint16(start + 4) === 12) details.profile ??= 'display-p3';
        const transfer = view.getUint16(start + 6);
        if (transfer === 16 || transfer === 18) {
          details.warnings.push('This is an HDR picture. Bright areas may look different.');
        }
      }
    }
  }
  details.hasMoreFrames = ascii(bytes, 8, 4) === 'avis';
  return details;
}

export function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export function uint24(view: DataView, at: number): number {
  return view.getUint16(at, true) | (view.getUint8(at + 2) << 16);
}
