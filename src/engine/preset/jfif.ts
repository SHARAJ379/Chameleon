/** A JPG states its DPI in the JFIF header, right after the two bytes that start the file. */
const MARKER = [0xff, 0xe0];
const NAME = [0x4a, 0x46, 0x49, 0x46, 0x00];

const hasJfif = (bytes: Uint8Array) =>
  MARKER.every((value, i) => bytes[2 + i] === value) &&
  NAME.every((value, i) => bytes[6 + i] === value);

export function setDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const density = [dpi >> 8, dpi & 0xff];
  // Units (1 is per inch), then the horizontal and vertical densities.
  const values = [1, ...density, ...density];
  if (hasJfif(bytes)) {
    const copy = bytes.slice();
    copy.set(values, 13);
    return copy;
  }
  // Length, name, version 1.01, the values, and no thumbnail.
  const segment = [...MARKER, 0, 16, ...NAME, 1, 1, ...values, 0, 0];
  const out = new Uint8Array(bytes.length + segment.length);
  out.set(bytes.subarray(0, 2));
  out.set(segment, 2);
  out.set(bytes.subarray(2), 2 + segment.length);
  return out;
}

export function readDpi(bytes: Uint8Array): number | null {
  if (!hasJfif(bytes)) return null;
  const unit = bytes[13];
  const density = ((bytes[14] ?? 0) << 8) | (bytes[15] ?? 0);
  // Unit 2 is dots per centimetre. 0 gives only a shape.
  if (unit === 1) return density;
  return unit === 2 ? Math.round(density * 2.54) : null;
}
