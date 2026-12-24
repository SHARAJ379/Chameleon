import type { Choice } from '@/engine/preset/make.ts';
import type { SheetLayout } from '@/engine/preset/sheet.ts';
import type { MakeResult, OpenResult, Rect } from '@/engine/preset/types.ts';
import type { Preset } from '@/presets/types.ts';
import type { Limits } from '@/engine/registry.ts';
import type { Modules } from '@/engine/image/wasm.ts';
import type { ConversionError, ImageOptions, Progress, Result } from '@/engine/types.ts';

export type Request =
  /** Answered once the worker's code has loaded. */
  | { type: 'prepare' }
  | { type: 'convert'; input: Blob; options: ImageOptions; modules: Modules; limits: Limits }
  | { type: 'preset-open'; input: Blob; modules: Modules; limits: Limits }
  | {
      type: 'preset-make';
      input: Blob;
      preset: Preset;
      choice: Choice;
      modules: Modules;
      limits: Limits;
    }
  | { type: 'preset-check'; file: Blob; name: string; preset: Preset; modules: Modules }
  | {
      type: 'sheet';
      input: Blob;
      crop: Rect;
      layout: SheetLayout;
      modules: Modules;
      limits: Limits;
    }
  | { type: 'zip'; files: { name: string; blob: Blob }[] };

export type Response =
  | { type: 'ready' }
  /** Sent as soon as a job arrives, before any work. */
  | { type: 'received' }
  | { type: 'progress'; progress: Progress }
  | { type: 'done'; result: Result | ConversionError }
  | { type: 'zipped'; blob: Blob }
  | { type: 'opened'; result: OpenResult }
  | { type: 'made'; result: MakeResult };
