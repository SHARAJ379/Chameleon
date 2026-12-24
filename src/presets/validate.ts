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
  /** `none`: the source gives no rule. `unknown`: it does, but the file doesn't say. */
  status: 'pass' | 'fail' | 'warn' | 'none' | 'unknown';
  /** Null where it can't be read. */
  actual: string | null;
  /** Null where the source asks for nothing. */
  wanted: string | null;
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
      // Only a JPG's DPI is read. One without it is known to have none.
      status:
        facts.format === 'jpg'
          ? verdict(facts.dpi === preset.dpi.value, preset.dpi.rule)
          : 'unknown',
      actual: facts.format === 'jpg' ? String(facts.dpi ?? 'not set') : null,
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

/** No rule is broken, and none was left unchecked. */
export const passes = (checks: readonly Check[]) =>
  checks.every(({ status }) => status !== 'fail' && status !== 'unknown');

/** Whether the dimensions were read, and are not the ones the preset asks for. */
export const differsInSize = (checks: readonly Check[]) =>
  checks.some(
    ({ label, status }) => label === 'Dimensions' && (status === 'fail' || status === 'warn'),
  );

function verdict(ok: boolean, rule: Strength = 'required'): Check['status'] {
  return ok ? 'pass' : rule === 'required' ? 'fail' : 'warn';
}

function format({ formats, formatUnstated }: Preset, facts: Facts): Check {
  const actual = facts.format.toUpperCase();
  const names = formats.map((each) => each.toUpperCase()).join(' or ');
  if (formatUnstated) return { label: 'Format', status: 'none', actual, wanted: null };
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
  const isRead = width !== null && height !== null;
  const actual = isRead ? `${String(width)}×${String(height)}` : null;
  if (pixels === undefined) return { label: 'Dimensions', status: 'none', actual, wanted: null };
  const { minWidth, maxWidth, minHeight, maxHeight, rule } = pixels;
  const side = (min: number, max: number) =>
    min === max ? String(min) : `${String(min)}–${String(max)}`;
  const note = rule === 'preferred' ? ' preferred' : '';
  return {
    label: 'Dimensions',
    status: isRead ? verdict(!outsidePixels({ pixels }, { width, height }), rule) : 'unknown',
    actual,
    wanted: `${side(minWidth, maxWidth)}×${side(minHeight, maxHeight)}${note}`,
  };
}

function fileSize(preset: Preset, { bytes }: Facts): Check {
  const { min, max } = byteRange(preset);
  const least = preset.sizeKB?.min;
  const most = preset.sizeKB?.max;
  if (least === undefined && most === undefined) {
    return { label: 'File size', status: 'none', actual: formatKB(bytes), wanted: null };
  }
  let wanted = '';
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
  if (hasColor === null) {
    return preset.color === 'any'
      ? { label: 'Color', status: 'none', actual: null, wanted: null }
      : { label: 'Color', status: 'unknown', actual: null, wanted: 'colour' };
  }
  const actual = hasColor ? 'colour' : 'black and white';
  return preset.color === 'any'
    ? { label: 'Color', status: 'none', actual, wanted: null }
    : { label: 'Color', status: verdict(hasColor), actual, wanted: 'colour' };
}
