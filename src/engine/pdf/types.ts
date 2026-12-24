import type { Size } from '../image/raster.ts';
import type { Found } from '../metadata.ts';
import type { ConversionError } from '../types.ts';

export interface PdfSource {
  file: Blob;
  name: string;
  password?: string;
}

export type Rotation = 0 | 90 | 180 | 270;

export interface PageRef {
  /** Index into the job's sources. */
  source: number;
  /** From 0. Ignored for pictures, which are one page each. */
  page: number;
  rotate: Rotation;
}

export interface ImageLayout {
  size: 'a4' | 'letter' | 'fit';
  /** In points, 1/72 of an inch. */
  margin: number;
}

export type PdfJob =
  | { kind: 'info'; source: PdfSource }
  | {
      kind: 'thumbnails';
      source: PdfSource;
      /** The longest side, in pixels. */
      side?: number;
      /** Draw only this page, from 0. */
      only?: number;
    }
  | {
      kind: 'build';
      sources: PdfSource[];
      outputs: { name: string; pages: PageRef[] }[];
      layout: ImageLayout;
    }
  | {
      kind: 'compress';
      source: PdfSource;
      mode: 'light' | 'strong';
      targetBytes: number | null;
    }
  /** Adds empty filler, until the file has at least `min` bytes and at most `max`. */
  | { kind: 'pad'; source: PdfSource; min: number; max: number }
  | { kind: 'grayscale'; source: PdfSource }
  | { kind: 'images'; source: PdfSource; format: 'jpg' | 'png'; dpi: number }
  | { kind: 'text'; source: PdfSource; format: 'txt' | 'md' }
  /** Lists what a PDF or picture gives away. */
  | { kind: 'inspect'; source: PdfSource }
  /** The same file without those details. */
  | { kind: 'clean'; source: PdfSource }
  | EditJob;

/** Where something sits on a page: fractions of the page, measured from the top left. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Corner =
  'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';

/** Jobs that change a PDF without redrawing it. */
export type EditJob =
  | {
      kind: 'sign';
      source: PdfSource;
      keepMetadata?: boolean;
      /** PNG bytes of the signature, with a transparent background. */
      png: Uint8Array<ArrayBuffer>;
      /** From 0. */
      placements: { page: number; box: Box }[];
    }
  | {
      kind: 'numbers';
      source: PdfSource;
      keepMetadata?: boolean;
      position: Corner;
      format: 'n' | 'n-of-total' | 'page-n' | 'page-n-of-total';
      start: number;
      /** Which pages get a number, such as "2-5, 8". Empty means all. */
      range: string;
      size: number;
    }
  | {
      kind: 'watermark';
      source: PdfSource;
      keepMetadata?: boolean;
      content: { text: string } | { png: Uint8Array<ArrayBuffer> };
      opacity: number;
      /** Degrees, counter-clockwise. */
      rotation: number;
      layout: 'single' | 'tiled';
      range: string;
      size: number;
    }
  | {
      kind: 'crop';
      source: PdfSource;
      keepMetadata?: boolean;
      /** Page index, from 0, or null for every page. */
      boxes: { page: number | null; box: Box }[];
    }
  | {
      kind: 'protect';
      source: PdfSource;
      /** Asked for to open the file. */
      password: string;
      /** For changing the permissions again. Left empty, a random one nobody knows is used. */
      ownerPassword: string;
      allowPrinting: boolean;
      allowCopying: boolean;
      keepMetadata?: boolean;
    }
  | { kind: 'unlock'; source: PdfSource; keepMetadata?: boolean };

export interface OutputFile {
  name: string;
  blob: Blob;
}

export interface PdfDone {
  ok: true;
  files: OutputFile[];
  /** All the files together, when there is more than one. */
  zip: Blob | null;
  warnings: string[];
  /** Page count, for `info`. */
  pages: number;
  /** Each page's size as it is shown, in points, for `info`. */
  sizes?: Size[];
  /** The hidden details, for `inspect` and `info`. */
  found?: Found[];
}

export type PdfResult = PdfDone | ConversionError;

export interface PdfLimits {
  bytes: number;
  pages: number;
}

export function pdfLimitsFor(deviceMemoryGb: number | undefined): PdfLimits {
  const isSmall = deviceMemoryGb !== undefined && deviceMemoryGb <= 4;
  return { bytes: 100_000_000, pages: isSmall ? 200 : 500 };
}
