export type InputFormat = 'jpg' | 'png' | 'webp' | 'avif' | 'gif' | 'bmp' | 'heic';
export type OutputFormat = 'jpg' | 'png' | 'webp' | 'avif';

export type Resize =
  | { mode: 'none' }
  | { mode: 'percent'; percent: number }
  /** A missing side follows from the other. With both, the image fits inside them unless `stretch`. */
  | { mode: 'pixels'; width: number | null; height: number | null; stretch: boolean };

export interface ImageOptions {
  format: OutputFormat;
  /** 1 to 100. Ignored for PNG, which is lossless, and when `targetBytes` is set. */
  quality: number;
  /** The output must not be larger than this. */
  targetBytes: number | null;
  /** Allows smaller dimensions when quality alone can't reach `targetBytes`. */
  allowShrink: boolean;
  /** `preset` never changes dimensions to reach a size, whatever `allowShrink` says. */
  sizing: 'free' | 'preset';
  resize: Resize;
  color: 'original' | 'grayscale' | 'black-white';
  /** -100 to 100 */
  brightness: number;
  /** -100 to 100 */
  contrast: number;
  /** Copies camera and location details. Only possible from JPG to JPG. */
  keepMetadata: boolean;
}

export type Stage = 'opening' | 'adjusting' | 'saving' | 'checking';

export interface Progress {
  stage: Stage;
  /** 0 to 1, counted in finished steps. The codecs don't report progress within a step. */
  fraction: number;
}

export type ErrorCode =
  | 'unsupported'
  | 'locked'
  | 'corrupt'
  | 'too-large'
  /** The file is fine, but what was asked for is too large. */
  | 'result-too-large'
  | 'target-unreachable'
  | 'out-of-memory'
  | 'check-failed'
  | 'no-text'
  | 'crashed';

export interface ConversionError {
  ok: false;
  code: ErrorCode;
  /** Plain language, ready to show. */
  message: string;
}

export interface Result {
  ok: true;
  blob: Blob;
  format: OutputFormat;
  width: number;
  height: number;
  /** The quality that was used, or null for PNG. */
  quality: number | null;
  /** Anything that was lost or changed and that the user didn't ask for. */
  warnings: string[];
  /** A copy of the original that every browser can show. Only for HEIC. */
  preview: Blob | null;
}

export type Convert<Options> = (
  input: Blob,
  options: Options,
  onProgress: (progress: Progress) => void,
) => Promise<Result | ConversionError>;

/** Thrown inside the engine for expected failures. `convert` turns it into a ConversionError. */
export class Failure extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
