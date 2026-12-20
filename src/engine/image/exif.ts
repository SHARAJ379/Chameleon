import { ascii, join, jpegSegments, viewOf } from './inspect.ts';

const ORIENTATION = 0x112;
const THUMBNAIL_START = 0x201;
const THUMBNAIL_LENGTH = 0x202;

/** The EXIF segment of a JPEG, ready to put in another one, or null if there is none to keep. */
export function copyExif(jpeg: Uint8Array): Uint8Array | null {
  for (const { marker, start, end } of jpegSegments(jpeg)) {
    if (marker !== 0xe1 || ascii(jpeg, start, 6) !== 'Exif\0\0') continue;
    const segment = jpeg.slice(start - 4, end);
    try {
      cleanUp(segment.subarray(10));
      return segment;
    } catch {
      return null;
    }
  }
  return null;
}

export function insertExif(jpeg: Uint8Array, segment: Uint8Array): Uint8Array<ArrayBuffer> {
  return join([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

/**
 * The pixels are already upright, so a leftover rotation would turn them twice. The thumbnail still
 * shows the original, which the user may have changed for a reason, so it is wiped.
 */
function cleanUp(tiff: Uint8Array): void {
  const view = viewOf(tiff);
  const little = view.getUint16(0) === 0x4949;
  const entriesOf = (directory: number) =>
    Array.from({ length: view.getUint16(directory, little) }, (_, i) => {
      const at = directory + 2 + i * 12;
      return { at, tag: view.getUint16(at, little) };
    });

  const main = view.getUint32(4, little);
  const mainEntries = entriesOf(main);
  for (const { at, tag } of mainEntries) if (tag === ORIENTATION) view.setUint16(at + 8, 1, little);

  const link = main + 2 + mainEntries.length * 12;
  const thumbnail = view.getUint32(link, little);
  if (thumbnail === 0) return;
  const entries = entriesOf(thumbnail);
  const value = (wanted: number) => {
    const entry = entries.find(({ tag }) => tag === wanted);
    return entry === undefined ? 0 : view.getUint32(entry.at + 8, little);
  };
  const start = value(THUMBNAIL_START);
  tiff.fill(0, start, start + value(THUMBNAIL_LENGTH));
  view.setUint32(link, 0, little);
}
