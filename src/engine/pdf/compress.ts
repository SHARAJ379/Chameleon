import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFObject,
} from '@cantoo/pdf-lib';
import { unzlibSync } from 'fflate';
import type { Codecs } from '../image/codecs.ts';
import { createRaster, scaleSize, type Raster } from '../image/raster.ts';

export interface Level {
  quality: number;
  /** Longest side of any embedded picture. */
  maxSide: number;
}

/** Tried in order until the target size is reached. */
export const LIGHT_LEVELS: readonly Level[] = [
  { quality: 75, maxSide: 2200 },
  { quality: 60, maxSide: 1600 },
  { quality: 45, maxSide: 1200 },
  { quality: 30, maxSide: 900 },
];

const name = (value: string) => PDFName.of(value);

/** Re-compresses the pictures in place. Text, links and everything else stay as they are. */
export async function compressPictures(
  doc: PDFDocument,
  codecs: Codecs,
  level: Level,
): Promise<void> {
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const { dict } = object;
    if (dict.lookup(name('Subtype')) !== name('Image')) continue;
    try {
      const smaller = await recompress(doc, object, codecs, level);
      if (smaller !== null) doc.context.assign(ref, smaller);
    } catch {
      // A picture that can't be read is left exactly as it was.
    }
  }
}

async function recompress(
  doc: PDFDocument,
  stream: PDFRawStream,
  codecs: Codecs,
  { quality, maxSide }: Level,
): Promise<PDFRawStream | null> {
  const { dict } = stream;
  // Masks, remapped colors and unusual layouts would change meaning if re-encoded.
  if (['ImageMask', 'Mask', 'Decode', 'DecodeParms', 'Matte'].some((key) => dict.has(name(key)))) {
    return null;
  }
  const channels = channelsOf(dict.lookup(name('ColorSpace')));
  if (channels === null) return null;
  const width = numberAt(dict, 'Width');
  const height = numberAt(dict, 'Height');
  const listed = dict.lookup(name('Filter'));
  const filters =
    listed instanceof PDFArray
      ? listed.asArray().map((each) => doc.context.lookup(each))
      : [listed];
  // Some tools wrap a JPG in a text encoding as well. Those layers are undone first.
  const filter = filters.at(-1);
  const bytes = unwrap(doc, stream, filters.slice(0, -1));
  if (bytes === null) return null;

  let raster: Raster;
  if (filter === name('DCTDecode')) {
    ({ raster } = await codecs.decode('jpg', bytes));
  } else if (filter === name('FlateDecode') && numberAt(dict, 'BitsPerComponent') === 8) {
    const samples = unzlibSync(bytes);
    if (samples.length < width * height * channels) return null;
    raster = createRaster(width, height);
    for (let i = 0; i < width * height; i++) {
      for (let c = 0; c < 3; c++) {
        raster.data[i * 4 + c] = samples[i * channels + (channels === 3 ? c : 0)] ?? 0;
      }
      raster.data[i * 4 + 3] = 255;
    }
  } else {
    return null;
  }
  // An EXIF rotation would turn the pixels, which a PDF never does.
  if (raster.width !== width || raster.height !== height) return null;

  const scale = Math.min(1, maxSide / Math.max(width, height));
  const size = scaleSize(raster, scale);
  const resized = codecs.resize(raster, size);
  const encoded =
    channels === 1
      ? await codecs.encodeGrayJpg(resized, quality)
      : await codecs.encode('jpg', resized, quality);
  if (encoded.length >= stream.getContents().length) return null;

  const next = dict.clone(doc.context);
  next.set(name('Width'), PDFNumber.of(size.width));
  next.set(name('Height'), PDFNumber.of(size.height));
  next.set(name('BitsPerComponent'), PDFNumber.of(8));
  next.set(name('Filter'), name('DCTDecode'));
  next.set(name('Length'), PDFNumber.of(encoded.length));
  return PDFRawStream.of(next, encoded);
}

function unwrap(
  doc: PDFDocument,
  stream: PDFRawStream,
  outer: (PDFObject | undefined)[],
): Uint8Array<ArrayBuffer> | null {
  if (outer.length === 0) return new Uint8Array(stream.getContents());
  const known = ['ASCII85Decode', 'ASCIIHexDecode', 'FlateDecode'].map(name);
  if (!outer.every((each) => known.includes(each as PDFName))) return null;
  const dict = stream.dict.clone(doc.context);
  dict.set(name('Filter'), doc.context.obj(outer as PDFName[]));
  return new Uint8Array(decodePDFRawStream(PDFRawStream.of(dict, stream.getContents())).decode());
}

function channelsOf(space: PDFObject | undefined): 1 | 3 | null {
  if (space === name('DeviceRGB')) return 3;
  if (space === name('DeviceGray')) return 1;
  if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) {
    const profile = space.lookup(1);
    const count = profile instanceof PDFStream ? numberAt(profile.dict, 'N') : 0;
    return count === 1 || count === 3 ? count : null;
  }
  return null;
}

function numberAt(dict: PDFDict, key: string): number {
  const value = dict.lookup(name(key));
  return value instanceof PDFNumber ? value.asNumber() : 0;
}

/** Removes document and page metadata, then every object that nothing points to. */
export function stripExtras(doc: PDFDocument): void {
  const { context } = doc;
  delete context.trailerInfo.Info;
  for (const node of [doc.catalog, ...doc.getPages().map((page) => page.node)]) {
    for (const key of ['Metadata', 'PieceInfo', 'Thumb']) node.delete(name(key));
  }
  // Pictures and fonts can carry a metadata stream of their own.
  for (const [, object] of context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFStream ? object.dict : object;
    if (dict instanceof PDFDict) dict.delete(name('Metadata'));
  }
  collectGarbage(doc);
}

/**
 * Drops every object that nothing points to. That includes what a loaded file leaves behind: its
 * old cross-reference stream, its packed-object streams and the lock's own dictionary, which would
 * otherwise be saved again and make the new file ask for a password.
 */
export function collectGarbage(doc: PDFDocument): void {
  const { context } = doc;
  const used = new Set<PDFRef>();
  const queue: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info];
  while (queue.length > 0) {
    const object = queue.pop();
    if (object instanceof PDFRef) {
      if (used.has(object)) continue;
      used.add(object);
      queue.push(context.lookup(object));
    } else if (object instanceof PDFDict) {
      queue.push(...object.values());
    } else if (object instanceof PDFArray) {
      queue.push(...object.asArray());
    } else if (object instanceof PDFStream) {
      queue.push(object.dict);
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!used.has(ref)) context.delete(ref);
  }
}
