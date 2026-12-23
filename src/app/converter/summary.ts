import { OUTPUTS } from '@/engine/registry.ts';
import type { ImageOptions, Resize } from '@/engine/types.ts';
import { formatDimensions, unbroken } from '../units.ts';

/**
 * What the settings add up to, for the row they fold into. Everything that was changed is named, as
 * long as it does something for the chosen format.
 */
export function summaryOf(options: ImageOptions): string {
  const { format, targetBytes, resize, color } = options;
  const parts: string[] = [];
  if (targetBytes !== null) {
    parts.push(unbroken(`under ${String(targetBytes / 1000)} KB`));
    if (!options.allowShrink) parts.push('not shrunk to fit');
  } else if (OUTPUTS[format].hasQuality) {
    parts.push(`quality\u00a0${String(options.quality)}`);
  }
  const dimensions = describe(resize);
  if (dimensions !== null) parts.push(dimensions);
  // Under a size limit, the picture may still be made smaller.
  else if (targetBytes === null) parts.push('same dimensions');
  if (color !== 'original') parts.push(color === 'grayscale' ? 'grayscale' : 'black and white');
  for (const key of ['brightness', 'contrast'] as const) {
    const value = options[key];
    if (value !== 0) parts.push(`${key}\u00a0${value > 0 ? '+' : ''}${String(value)}`);
  }
  if (options.keepMetadata && format === 'jpg') parts.push('camera and location details kept');
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function describe(resize: Resize): string | null {
  if (resize.mode === 'none') return null;
  if (resize.mode === 'percent') return `scaled to ${String(resize.percent)}%`;
  const { width, height, stretch } = resize;
  if (width === null) return height === null ? null : `${String(height)}\u00a0high`;
  if (height === null) return `${String(width)}\u00a0wide`;
  return `${stretch ? 'stretched to ' : ''}${formatDimensions(width, height)}`;
}
