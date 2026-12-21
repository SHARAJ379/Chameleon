import type { Check } from '../../presets/validate.ts';
import type { Size } from '../image/raster.ts';
import type { ConversionError } from '../types.ts';

/** A rectangle in the picture's own pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Opened {
  ok: true;
  /** A picture of the whole file, small enough to show, for placing the crop. */
  preview: Blob;
  /** The real size, which the crop is measured in. */
  width: number;
  height: number;
  warnings: string[];
}

export interface Made {
  ok: true;
  blob: Blob;
  name: string;
  checks: Check[];
  warnings: string[];
}

export interface Unmade extends ConversionError {
  /** Other pixel dimensions that could reach the size. Never used without the user asking. */
  suggestion?: Size;
}

export type OpenResult = Opened | ConversionError;
export type MakeResult = Made | Unmade;
