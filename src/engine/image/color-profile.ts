import { ascii, viewOf } from './inspect.ts';
import type { Raster } from './raster.ts';

/*
 * Metadata is removed from every output, and that includes the color profile. Phone photos are often
 * in Display P3 and would look faded without it, so the pixels are converted to sRGB first.
 */

/** Three rows of three. */
type Matrix = readonly number[];
type Curve = (value: number) => number;

interface Profile {
  /** Linear RGB to XYZ (D50). */
  matrix: Matrix;
  curves: readonly Curve[];
}

const SRGB_CURVE: Curve = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const DISPLAY_P3: Profile = {
  matrix: [0.51512, 0.29198, 0.1571, 0.2412, 0.69225, 0.06657, -0.00105, 0.04189, 0.78407],
  curves: [SRGB_CURVE, SRGB_CURVE, SRGB_CURVE],
};

const XYZ_TO_SRGB: Matrix = [
  3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.033454, 0.0719453, -0.2289914,
  1.4052427,
];

/** Converts the pixels to sRGB, in place. Returns false if the profile is a kind it can't read. */
export function convertToSrgb(raster: Raster, source: Uint8Array | 'display-p3'): boolean {
  let profile: Profile | null;
  try {
    profile = source === 'display-p3' ? DISPLAY_P3 : parseProfile(source);
  } catch {
    return false;
  }
  if (profile === null) return false;

  const toSrgb = multiply(XYZ_TO_SRGB, profile.matrix);
  const tables = profile.curves.map((curve) =>
    Float32Array.from({ length: 256 }, (_, i) => curve(i / 255)),
  );
  if (isAlreadySrgb(toSrgb, tables)) return true;

  const encode = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
    const v = i / 4096;
    return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  });
  const [reds = new Float32Array(), greens = reds, blues = reds] = tables;
  const { data } = raster;
  for (let i = 0; i < data.length; i += 4) {
    const red = reds[data[i] ?? 0] ?? 0;
    const green = greens[data[i + 1] ?? 0] ?? 0;
    const blue = blues[data[i + 2] ?? 0] ?? 0;
    for (let c = 0; c < 3; c++) {
      const linear =
        (toSrgb[c * 3] ?? 0) * red +
        (toSrgb[c * 3 + 1] ?? 0) * green +
        (toSrgb[c * 3 + 2] ?? 0) * blue;
      data[i + c] = encode[Math.round(Math.min(1, Math.max(0, linear)) * 4096)] ?? 0;
    }
  }
  return true;
}

function isAlreadySrgb(toSrgb: Matrix, tables: readonly Float32Array[]): boolean {
  return (
    toSrgb.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 0.01) &&
    tables.every((table) => table.every((v, i) => Math.abs(v - SRGB_CURVE(i / 255)) < 0.01))
  );
}

/** Reads profiles made of three primaries and three curves, which covers cameras and screens. */
function parseProfile(bytes: Uint8Array): Profile | null {
  if (ascii(bytes, 16, 4) !== 'RGB ' || ascii(bytes, 20, 4) !== 'XYZ ') return null;
  const view = viewOf(bytes);
  const tags = new Map<string, number>();
  const count = view.getUint32(128);
  for (let i = 0; i < count; i++) {
    tags.set(ascii(bytes, 132 + i * 12, 4), view.getUint32(136 + i * 12));
  }
  // With a lookup table present, the primaries are only an approximation.
  if (tags.has('A2B0')) return null;

  const matrix: number[] = [];
  for (const offset of [8, 12, 16]) {
    for (const tag of ['rXYZ', 'gXYZ', 'bXYZ']) {
      const at = tags.get(tag);
      if (at === undefined) return null;
      matrix.push(fixed(view, at + offset));
    }
  }
  const curves: Curve[] = [];
  for (const tag of ['rTRC', 'gTRC', 'bTRC']) {
    const at = tags.get(tag);
    const curve = at === undefined ? null : parseCurve(bytes, view, at);
    if (curve === null) return null;
    curves.push(curve);
  }
  return { matrix, curves };
}

function parseCurve(bytes: Uint8Array, view: DataView, at: number): Curve | null {
  const type = ascii(bytes, at, 4);
  if (type === 'curv') {
    const count = view.getUint32(at + 8);
    if (count === 0) return (v) => v;
    if (count === 1) {
      const gamma = view.getUint16(at + 12) / 256;
      return (v) => v ** gamma;
    }
    const point = (i: number) => view.getUint16(at + 12 + Math.min(i, count - 1) * 2) / 65535;
    return (v) => {
      const position = v * (count - 1);
      const low = Math.floor(position);
      return point(low) + (point(low + 1) - point(low)) * (position - low);
    };
  }
  if (type !== 'para') return null;

  // The five formulas of the ICC specification, section 10.18.
  const kind = view.getUint16(at + 8);
  const p = (i: number) => fixed(view, at + 12 + i * 4);
  const gamma = p(0);
  if (kind === 0) return (v) => v ** gamma;
  const a = p(1);
  const b = p(2);
  if (kind === 1) return (v) => (v >= -b / a ? (a * v + b) ** gamma : 0);
  const c = p(3);
  if (kind === 2) return (v) => (v >= -b / a ? (a * v + b) ** gamma + c : c);
  const d = p(4);
  if (kind === 3) return (v) => (v >= d ? (a * v + b) ** gamma : c * v);
  if (kind !== 4) return null;
  const e = p(5);
  const f = p(6);
  return (v) => (v >= d ? (a * v + b) ** gamma + e : c * v + f);
}

function fixed(view: DataView, at: number): number {
  return view.getInt32(at) / 65536;
}

function multiply(a: Matrix, b: Matrix): Matrix {
  return Array.from({ length: 9 }, (_, i) => {
    const row = Math.floor(i / 3) * 3;
    const column = i % 3;
    return [0, 1, 2].reduce((sum, k) => sum + (a[row + k] ?? 0) * (b[column + k * 3] ?? 0), 0);
  });
}
