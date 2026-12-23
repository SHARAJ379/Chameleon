export function formatBytes(bytes: number): string {
  if (bytes < 1000) return unbroken(`${String(bytes)} B`);
  if (bytes < 999_500) return unbroken(`${String(Math.round(bytes / 1000))} KB`);
  return unbroken(`${(bytes / 1e6).toFixed(1)} MB`);
}

export function formatDimensions(width: number, height: number): string {
  return unbroken(`${String(width)} × ${String(height)}`);
}

const NUMBER = String.raw`\d[\d.,]*`;
const UNIT = 'B|KB|MB|bytes|million|pixels?|mm|cm|inch|dpi|pages?';
const MEASURE = new RegExp(`${NUMBER}(?: ?[×–-] ?${NUMBER})*(?: (?:${UNIT})\\b)*`, 'g');

/**
 * The same text, but with every number on the same line as its unit, and dimensions and ranges in one
 * piece. A no-break space does that for spaces. After a dash it takes a word joiner, which is invisible.
 */
export function unbroken(text: string): string {
  return text.replace(MEASURE, (measure) =>
    measure.replaceAll(/–|-(?= )/g, '$&\u2060').replaceAll(' ', '\u00a0'),
  );
}
