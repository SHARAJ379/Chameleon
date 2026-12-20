import type { Preset, Strength } from './types.ts';

/** What the finished file really is, read back from its bytes. */
export interface Facts {
  format: string;
  bytes: number;
  /** Null for PDFs. */
  width: number | null;
  height: number | null;
  /** Null for PDFs. */
  hasColor: boolean | null;
  dpi: number | null;
  name: string;
}

export interface Check {
  label: 'Format' | 'Dimensions' | 'File size' | 'Color' | 'DPI' | 'File name';
  status: 'pass' | 'fail' | 'warn';
  actual: string;
  /** What the source asks for, or that it asks for nothing. */
  wanted: string;
}

/**
 * Sources don't say whether a KB is 1000 or 1024 bytes, so a file has to satisfy both: the larger
 * one for a minimum and the smaller one for a maximum.
 */
export function byteRange({ sizeKB }: Pick<Preset, 'sizeKB'>): { min: number; max: number } {
  return {
    min: sizeKB?.min === undefined ? 0 : sizeKB.min * 1024,
    max: sizeKB?.max === undefined ? Infinity : sizeKB.max * 1000,
  };
}

export function formatKB(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} KB`;
}

export function validate(preset: Preset, facts: Facts): Check[] {
  const checks: Check[] = [
    format(preset, facts),
    dimensions(preset, facts),
    fileSize(preset, facts),
    color(preset, facts),
  ];
  if (preset.dpi !== undefined) {
    checks.push({
      label: 'DPI',
      status: verdict(facts.dpi === preset.dpi.value, preset.dpi.rule),
      actual: facts.dpi === null ? 'not set' : String(facts.dpi),
      wanted: `${String(preset.dpi.value)}${preset.dpi.rule === 'preferred' ? ' preferred' : ''}`,
    });
  }
  if (preset.fileName !== undefined) {
    checks.push({
      label: 'File name',
      status: verdict(facts.name.replace(/\.\w+$/, '') === preset.fileName),
      actual: facts.name,
      wanted: preset.fileName,
    });
  }
  return checks;
}

export const passes = (checks: readonly Check[]) => checks.every(({ status }) => status !== 'fail');

function verdict(ok: boolean, rule: Strength = 'required'): Check['status'] {
  return ok ? 'pass' : rule === 'required' ? 'fail' : 'warn';
}

function format({ formats, formatUnstated }: Preset, facts: Facts): Check {
  const actual = facts.format.toUpperCase();
  const names = formats.map((each) => each.toUpperCase()).join(' or ');
  if (formatUnstated) {
    return { label: 'Format', status: 'pass', actual, wanted: `not stated; saved as ${names}` };
  }
  const ok = formats.some((each) => each === facts.format);
  return { label: 'Format', status: verdict(ok), actual, wanted: names };
}

/** Whether these dimensions are not the ones the preset asks for. */
export function outsidePixels(
  { pixels }: Pick<Preset, 'pixels'>,
  { width, height }: { width: number; height: number },
): boolean {
  if (pixels === undefined) return false;
  const { minWidth, maxWidth, minHeight, maxHeight } = pixels;
  return width < minWidth || width > maxWidth || height < minHeight || height > maxHeight;
}

function dimensions({ pixels }: Preset, { width, height }: Facts): Check {
  const actual =
    width === null || height === null ? 'not a picture' : `${String(width)}×${String(height)}`;
  if (pixels === undefined) {
    return { label: 'Dimensions', status: 'pass', actual, wanted: 'no rule' };
  }
  const { minWidth, maxWidth, minHeight, maxHeight, rule } = pixels;
  const fits =
    width !== null &&
    height !== null &&
    width >= minWidth &&
    width <= maxWidth &&
    height >= minHeight &&
    height <= maxHeight;
  const side = (min: number, max: number) =>
    min === max ? String(min) : `${String(min)}–${String(max)}`;
  const note = rule === 'preferred' ? ' preferred' : '';
  return {
    label: 'Dimensions',
    status: verdict(fits, rule),
    actual,
    wanted: `${side(minWidth, maxWidth)}×${side(minHeight, maxHeight)}${note}`,
  };
}

function fileSize(preset: Preset, { bytes }: Facts): Check {
  const { min, max } = byteRange(preset);
  const least = preset.sizeKB?.min;
  const most = preset.sizeKB?.max;
  let wanted = 'no rule';
  if (least !== undefined && most !== undefined) wanted = `${String(least)}–${String(most)} KB`;
  else if (most !== undefined) wanted = `at most ${String(most)} KB`;
  else if (least !== undefined) wanted = `at least ${String(least)} KB`;
  const ok = bytes >= min && bytes <= max;
  // "51.0 KB" looks like enough for a 50 KB minimum, so a failure spells out the bytes.
  if (!ok) {
    const limit = bytes < min ? `at least ${count(min)}` : `at most ${count(max)}`;
    wanted += `, which here means ${limit} bytes`;
  }
  const actual = ok ? formatKB(bytes) : `${formatKB(bytes)} (${count(bytes)} bytes)`;
  return { label: 'File size', status: verdict(ok), actual, wanted };
}

const count = (n: number) => n.toLocaleString('en-US');

function color(preset: Preset, { hasColor }: Facts): Check {
  const seen = hasColor ? 'colour' : 'black and white';
  const actual = hasColor === null ? 'not checked' : seen;
  return preset.color === 'any'
    ? { label: 'Color', status: 'pass', actual, wanted: 'no rule' }
    : { label: 'Color', status: verdict(hasColor === true), actual, wanted: 'colour' };
}
