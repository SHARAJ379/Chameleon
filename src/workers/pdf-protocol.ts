import type { PdfAssets } from '@/engine/pdf/render.ts';
import type { PdfJob, PdfResult } from '@/engine/pdf/types.ts';
import type { PdfContext } from '@/engine/pdf/run.ts';

export interface PdfRequest {
  job: PdfJob;
  modules: PdfContext['modules'];
  assets: PdfAssets;
  limits: PdfContext['limits'];
}

export type PdfResponse =
  | { type: 'loaded' }
  | { type: 'progress'; fraction: number }
  | { type: 'thumbnail'; page: number; blob: Blob }
  | { type: 'done'; result: PdfResult };
