import type { Limits } from '@/engine/registry.ts';
import type { Modules } from '@/engine/image/wasm.ts';
import type { ConversionError, ImageOptions, Progress, Result } from '@/engine/types.ts';

export type Request =
  /** Answered once the worker's code has loaded. */
  | { type: 'prepare' }
  | { type: 'convert'; input: Blob; options: ImageOptions; modules: Modules; limits: Limits }
  | { type: 'zip'; files: { name: string; blob: Blob }[] };

export type Response =
  | { type: 'ready' }
  | { type: 'progress'; progress: Progress }
  | { type: 'done'; result: Result | ConversionError }
  | { type: 'zipped'; blob: Blob };
