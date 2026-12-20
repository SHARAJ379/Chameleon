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
  | { kind: 'thumbnails'; source: PdfSource }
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
  | { kind: 'grayscale'; source: PdfSource }
  | { kind: 'images'; source: PdfSource; format: 'jpg' | 'png'; dpi: number };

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
