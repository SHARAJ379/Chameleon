import type { Codecs } from '../image/codecs.ts';
import { createRaster, flattenOnWhite, type Raster } from '../image/raster.ts';
import type { Limits } from '../registry.ts';
import { setDpi } from './jfif.ts';
import { cropRaster, guard, open } from './make.ts';
import type { MakeResult, Rect } from './types.ts';

export const SHEET_DPI = 300;

/** Common photo paper. These layouts are ours, not part of any official rule. */
export const PAPERS = {
  '4x6': { label: '4 × 6 inch', widthMm: 152.4, heightMm: 101.6 },
  a4: { label: 'A4', widthMm: 210, heightMm: 297 },
} as const;

export type Paper = keyof typeof PAPERS;

export interface SheetLayout {
  paper: Paper;
  widthMm: number;
  heightMm: number;
}

const pixels = (mm: number) => Math.round((mm / 25.4) * SHEET_DPI);
const GAP = pixels(2);
const EDGE = pixels(2);

/** Where the photos go: as many as fit, centred. */
export function arrange({ paper, widthMm, heightMm }: SheetLayout) {
  const page = { width: pixels(PAPERS[paper].widthMm), height: pixels(PAPERS[paper].heightMm) };
  const photo = { width: pixels(widthMm), height: pixels(heightMm) };
  const count = (space: number, side: number) =>
    Math.floor((space - 2 * EDGE + GAP) / (side + GAP));
  const columns = count(page.width, photo.width);
  const rows = count(page.height, photo.height);
  const left = Math.floor((page.width - columns * (photo.width + GAP) + GAP) / 2);
  const top = Math.floor((page.height - rows * (photo.height + GAP) + GAP) / 2);
  const places = Array.from({ length: columns * rows }, (_, i) => ({
    x: left + (i % columns) * (photo.width + GAP),
    y: top + Math.floor(i / columns) * (photo.height + GAP),
  }));
  return { page, photo, places };
}

export function makeSheet(
  codecs: Codecs,
  limits: Limits,
  input: Blob,
  crop: Rect,
  layout: SheetLayout,
): Promise<MakeResult> {
  return guard(async (): Promise<MakeResult> => {
    const { raster, warnings } = await open(codecs, limits, input);
    const { page, photo, places } = arrange(layout);
    const cut = cropRaster(raster, crop);
    if (photo.width > cut.width * 1.05) {
      warnings.push('The part you chose is small for printing, so the photos may look soft.');
    }
    const resized = codecs.resize(cut, photo);
    const one = { ...resized, data: resized.data.slice() };
    flattenOnWhite(one);
    const sheet = createRaster(page.width, page.height);
    sheet.data.fill(255);
    for (const place of places) paste(sheet, one, place.x, place.y);
    const bytes = setDpi(await codecs.encode('jpg', sheet, 95), SHEET_DPI);
    return {
      ok: true,
      blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
      name: `photo-sheet-${layout.paper}.jpg`,
      checks: [],
      warnings,
    };
  });
}

/** Puts one photo down with a thin gray line around it to cut along. */
function paste(sheet: Raster, photo: Raster, left: number, top: number): void {
  for (let y = -1; y <= photo.height; y++) {
    for (let x = -1; x <= photo.width; x++) {
      const at = ((top + y) * sheet.width + left + x) * 4;
      sheet.data.fill(160, at, at + 3);
    }
  }
  for (let y = 0; y < photo.height; y++) {
    const from = y * photo.width * 4;
    sheet.data.set(
      photo.data.subarray(from, from + photo.width * 4),
      ((top + y) * sheet.width + left) * 4,
    );
  }
}
