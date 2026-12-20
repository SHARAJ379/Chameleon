import type { InputFormat, OutputFormat } from './types.ts';

interface Output {
  label: string;
  mime: string;
  extension: string;
  hasQuality: boolean;
  /** Longest side the format, or its encoder, can hold. */
  maxSide: number;
}

export const OUTPUTS: Readonly<Record<OutputFormat, Output>> = {
  webp: { label: 'WebP', mime: 'image/webp', extension: 'webp', hasQuality: true, maxSide: 16383 },
  jpg: { label: 'JPG', mime: 'image/jpeg', extension: 'jpg', hasQuality: true, maxSide: 65500 },
  png: { label: 'PNG', mime: 'image/png', extension: 'png', hasQuality: false, maxSide: 65535 },
  avif: { label: 'AVIF', mime: 'image/avif', extension: 'avif', hasQuality: true, maxSide: 16384 },
};

export const INPUT_LABELS: Readonly<Record<InputFormat, string>> = {
  jpg: 'JPG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  gif: 'GIF',
  bmp: 'BMP',
  heic: 'HEIC',
};

/** For the file picker. Files are identified by their content, so this is only a filter. */
export const ACCEPT =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/heic,image/heif,.heic,.heif,.avif,.bmp';

export interface Limits {
  bytes: number;
  pixels: number;
}

/** An image takes 4 bytes per pixel once opened, and several copies are in memory at a time. */
export function limitsFor(deviceMemoryGb: number | undefined): Limits {
  const isSmall = deviceMemoryGb !== undefined && deviceMemoryGb <= 4;
  return { bytes: 100_000_000, pixels: isSmall ? 25_000_000 : 50_000_000 };
}
