import { parse } from 'exifr/dist/lite.esm.mjs';
import { ascii, detectFormat, join, jpegSegments, riffChunks, viewOf } from './image/inspect.ts';
import type { InputFormat } from './types.ts';

export type Group = 'Location' | 'Device' | 'Author' | 'Software' | 'Dates' | 'Other';

export interface Found {
  group: Group;
  label: string;
  value: string;
}

export interface Pieces {
  /** The EXIF block, as a TIFF structure. */
  tiff: Uint8Array | null;
  /** XMP, as text. */
  xmp: string | null;
  /** Other places a name or a note can hide, by what they are called. */
  notes: Found[];
}

const TAGS: readonly [string, Group, string][] = [
  ['Make', 'Device', 'Camera maker'],
  ['Model', 'Device', 'Camera model'],
  ['LensModel', 'Device', 'Lens'],
  ['BodySerialNumber', 'Device', 'Camera serial number'],
  ['LensSerialNumber', 'Device', 'Lens serial number'],
  ['CameraOwnerName', 'Author', 'Owner'],
  ['Artist', 'Author', 'Author'],
  ['Copyright', 'Author', 'Copyright'],
  ['ImageDescription', 'Author', 'Description'],
  ['UserComment', 'Author', 'Comment'],
  ['Software', 'Software', 'Software'],
  ['DateTimeOriginal', 'Dates', 'Taken'],
  ['CreateDate', 'Dates', 'Created'],
  ['ModifyDate', 'Dates', 'Changed'],
];

const text = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString().replace('T', ' ').slice(0, 19);
  if (typeof value === 'string') return value.replaceAll('\0', '').trim() || null;
  if (typeof value === 'number') return String(value);
  return null;
};

/** exifr reads a block most surely when it sits in a JPEG, so a bare block is put in a tiny one. */
function wrapped(data: Uint8Array): Uint8Array {
  const header = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  viewOf(header).setUint16(4, 2 + 6 + data.length);
  return join([header, data, new Uint8Array([0xff, 0xd9])]);
}

/** The hidden details of an EXIF block, in words. */
async function describeTiff(tiff: Uint8Array): Promise<Found[]> {
  const found: Found[] = [];
  let tags: Record<string, unknown> | undefined;
  try {
    tags = (await parse(wrapped(tiff), { gps: true, tiff: true, exif: true, xmp: false })) as
      Record<string, unknown> | undefined;
  } catch {
    return [{ group: 'Other', label: 'EXIF block', value: 'present, but unreadable' }];
  }
  if (tags === undefined) return found;
  const { latitude, longitude } = tags;
  if (typeof latitude === 'number' && typeof longitude === 'number') {
    found.push({
      group: 'Location',
      label: 'GPS position',
      value: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    });
  }
  for (const [key, group, label] of TAGS) {
    const value = text(tags[key]);
    if (value !== null) found.push({ group, label, value });
  }
  return found;
}

export function describeXmp(xmp: string): Found[] {
  const found: Found[] = [
    { group: 'Other', label: 'XMP data', value: `${String(xmp.length)} characters` },
  ];
  const pick = (tag: string, group: Group, label: string) => {
    const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(xmp);
    const value = match?.[1]
      ?.replaceAll(/<[^>]+>/g, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim();
    if (value) found.push({ group, label, value });
  };
  pick('dc:creator', 'Author', 'Author (XMP)');
  pick('xmp:CreatorTool', 'Software', 'Software (XMP)');
  pick('xmp:CreateDate', 'Dates', 'Created (XMP)');
  pick('photoshop:City', 'Location', 'City (XMP)');
  return found;
}

const decode = (bytes: Uint8Array) => new TextDecoder('utf-8').decode(bytes);

const XMP_JPEG = 'http://ns.adobe.com/xap/1.0/\0';

/** Finds the places in an image where details can hide, for the formats that can be cleaned. */
export function piecesOf(bytes: Uint8Array, format: InputFormat): Pieces {
  const pieces: Pieces = { tiff: null, xmp: null, notes: [] };
  if (format === 'jpg') {
    for (const { marker, start, end } of jpegSegments(bytes)) {
      if (marker === 0xe1 && ascii(bytes, start, 6) === 'Exif\0\0') {
        pieces.tiff = bytes.subarray(start + 6, end);
      } else if (marker === 0xe1 && ascii(bytes, start, XMP_JPEG.length) === XMP_JPEG) {
        pieces.xmp = decode(bytes.subarray(start + XMP_JPEG.length, end));
      } else if (marker === 0xed) {
        pieces.notes.push({
          group: 'Other',
          label: 'IPTC block',
          value: 'press-photo captions and credits',
        });
      } else if (marker === 0xfe) {
        pieces.notes.push({
          group: 'Other',
          label: 'Comment',
          value: decode(bytes.subarray(start, end)).trim(),
        });
      }
    }
  } else if (format === 'png') {
    const view = viewOf(bytes);
    for (let at = 8; at + 12 <= bytes.length;) {
      const length = view.getUint32(at);
      const type = ascii(bytes, at + 4, 4);
      const content = bytes.subarray(at + 8, at + 8 + length);
      if (type === 'eXIf') pieces.tiff = content;
      if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        const name = ascii(content, 0, content.indexOf(0));
        if (type === 'iTXt' && name === 'XML:com.adobe.xmp') {
          pieces.xmp = decode(content.subarray(content.indexOf(0) + 5));
        } else if (type === 'tEXt') {
          pieces.notes.push({
            group: 'Other',
            label: `Note: ${name}`,
            value: decode(content.subarray(name.length + 1)).trim(),
          });
        } else {
          pieces.notes.push({
            group: 'Other',
            label: `Note: ${name}`,
            value: 'text stored in the file',
          });
        }
      }
      if (type === 'tIME') {
        pieces.notes.push({
          group: 'Dates',
          label: 'Last changed',
          value: `${String(view.getUint16(at + 8))}-${String(content[2]).padStart(2, '0')}-${String(content[3]).padStart(2, '0')}`,
        });
      }
      if (type === 'IEND') break;
      at += length + 12;
    }
  } else if (format === 'webp') {
    for (const { type, content } of riffChunks(bytes, 12)) {
      if (type === 'EXIF') {
        pieces.tiff = ascii(content, 0, 6) === 'Exif\0\0' ? content.subarray(6) : content;
      }
      if (type === 'XMP ') pieces.xmp = decode(content);
    }
  }
  return pieces;
}

/** What an image gives away, in words. Empty means nothing was found. */
export async function findImageMetadata(bytes: Uint8Array): Promise<Found[]> {
  const format = detectFormat(bytes);
  if (format === null) return [];
  let found: Found[] = [];
  if (format === 'heic' || format === 'avif') {
    // These keep their details inside the file in a way exifr can read whole.
    // Their details sit in a box structure that exifr's small build doesn't read.
    return [
      {
        group: 'Other',
        label: 'Possible hidden details',
        value: `${format.toUpperCase()} pictures usually carry location, device and date. They can’t be listed here, and are removed when the picture is converted.`,
      },
    ];
  }
  const pieces = piecesOf(bytes, format);
  if (pieces.tiff !== null) found.push(...(await describeTiff(pieces.tiff)));
  if (pieces.xmp !== null) found.push(...describeXmp(pieces.xmp));
  found.push(...pieces.notes);
  // The same detail can sit in the EXIF block and in XMP.
  found = found.filter(
    (item, at) =>
      found.findIndex((other) => other.label === item.label && other.value === item.value) === at,
  );
  return found;
}

/** A minimal EXIF block that holds only the turn flag, so a sideways photo stays upright. */
function orientationOnly(orientation: number): Uint8Array {
  const tiff = new Uint8Array(26);
  const view = viewOf(tiff);
  tiff.set([0x4d, 0x4d, 0x00, 0x2a], 0); // "MM", 42
  view.setUint32(4, 8); // the first directory
  view.setUint16(8, 1); // one entry
  view.setUint16(10, 0x112); // orientation
  view.setUint16(12, 3); // a short
  view.setUint32(14, 1); // one value
  view.setUint16(18, orientation);
  return tiff;
}

function orientationOf(tiff: Uint8Array | null): number {
  if (tiff === null) return 1;
  try {
    const view = viewOf(tiff);
    const little = view.getUint16(0) === 0x4949;
    const directory = view.getUint32(4, little);
    for (let i = 0; i < view.getUint16(directory, little); i++) {
      const at = directory + 2 + i * 12;
      if (view.getUint16(at, little) === 0x112) return view.getUint16(at + 8, little);
    }
  } catch {
    // A broken block has no usable flag.
  }
  return 1;
}

export interface Cleaned {
  bytes: Uint8Array<ArrayBuffer>;
  /** What was kept on purpose. */
  kept: string[];
}

/** The format cannot be cleaned without redrawing it. */
export class CannotClean extends Error {}

/**
 * The same picture without its hidden details. The pixels are not touched, so there is no loss.
 * A turn flag is kept, because without it a photo taken sideways would show sideways.
 */
export function cleanImage(bytes: Uint8Array): Cleaned {
  const format = detectFormat(bytes);
  if (format === 'jpg') return cleanJpeg(bytes);
  if (format === 'png') return cleanPng(bytes);
  if (format === 'webp') return cleanWebp(bytes);
  if (format === null) throw new CannotClean('That is not a picture Chameleon can read.');
  throw new CannotClean(
    `Chameleon can clean JPG, PNG and WebP pictures in place. For ${format.toUpperCase()}, convert it to another format with the image converter, which removes these details by default.`,
  );
}

function cleanJpeg(bytes: Uint8Array): Cleaned {
  const orientation = orientationOf(piecesOf(bytes, 'jpg').tiff);
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  const kept: string[] = [];
  if (orientation !== 1) {
    const tiff = orientationOnly(orientation);
    const header = new Uint8Array([0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    viewOf(header).setUint16(2, 2 + 6 + tiff.length);
    parts.push(header, tiff);
    kept.push('The turn flag, so the picture still shows upright.');
  }
  let end = 2;
  for (const { marker, start, end: next } of jpegSegments(bytes)) {
    const at = start - 4;
    end = next;
    const isExif = marker === 0xe1 && ascii(bytes, start, 6) === 'Exif\0\0';
    const isXmp = marker === 0xe1 && ascii(bytes, start, XMP_JPEG.length) === XMP_JPEG;
    // APP1 holds EXIF and XMP, APP13 holds IPTC, and comments are free text.
    if (isExif || isXmp || marker === 0xed || marker === 0xfe) continue;
    // Other APP1 blocks (such as a second XMP packet) go too. Color profiles and the rest stay.
    if (marker === 0xe1) continue;
    parts.push(bytes.subarray(at, next));
  }
  parts.push(bytes.subarray(end));
  return { bytes: join(parts), kept };
}

const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function cleanPng(bytes: Uint8Array): Cleaned {
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    if (!PNG_DROP.has(type)) parts.push(bytes.subarray(at, at + length + 12));
    at += length + 12;
  }
  return { bytes: join(parts), kept: [] };
}

function cleanWebp(bytes: Uint8Array): Cleaned {
  const chunks: Uint8Array[] = [];
  let flags = 0;
  for (let at = 12; at + 8 <= bytes.length;) {
    const length = viewOf(bytes).getUint32(at + 4, true);
    const type = ascii(bytes, at, 4);
    const whole = bytes.subarray(at, at + 8 + length + (length % 2));
    at += 8 + length + (length % 2);
    if (type === 'EXIF' || type === 'XMP ') {
      flags |= type === 'EXIF' ? 0x08 : 0x04;
      continue;
    }
    chunks.push(whole);
  }
  const body = join(chunks);
  const first = ascii(body, 0, 4);
  if (first === 'VP8X' && flags !== 0) body[8] = (body[8] ?? 0) & ~flags;
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  viewOf(header).setUint32(4, 4 + body.length, true);
  return { bytes: join([header, body]), kept: [] };
}
