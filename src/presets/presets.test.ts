import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import SIZES from '../app/presets/print-sizes.json' with { type: 'json' };
import { dateSchema, presetSchema, sourceSchema } from './schema.ts';
import type { Preset } from './types.ts';
import { byteRange, outsidePixels, passes, validate, type Check, type Facts } from './validate.ts';

const files = readdirSync('src/presets').filter((name) => name.endsWith('.json'));
const read = (name: string) => JSON.parse(readFileSync(`src/presets/${name}`, 'utf8')) as Preset;

/** A file that meets every rule of a preset. */
function good(preset: Preset): Facts {
  const { min, max } = byteRange(preset);
  const isPdf = preset.formats[0] === 'pdf';
  return {
    format: preset.formats[0] ?? 'jpg',
    bytes: max === Infinity ? Math.max(min, 50_000) : Math.floor((min + max) / 2),
    width: isPdf ? null : (preset.pixels?.minWidth ?? 600),
    height: isPdf ? null : (preset.pixels?.minHeight ?? 750),
    hasColor: isPdf ? null : true,
    dpi: preset.dpi?.value ?? null,
    name: `${preset.fileName ?? preset.id}.jpg`,
  };
}

const failed = (preset: Preset, change: Partial<Facts>) =>
  validate(preset, { ...good(preset), ...change })
    .filter(({ status }) => status === 'fail')
    .map(({ label }) => label);

describe.each(files)('%s', (name) => {
  const preset = read(name);

  it('follows the format, with a source and a real date', () => {
    expect(presetSchema.safeParse(preset).error).toBeUndefined();
    expect(`${preset.id}.json`).toBe(name);
  });

  it('passes a file that meets it', () => {
    const checks = validate(preset, good(preset));
    expect(checks.map(({ status }) => status)).not.toContain('fail');
    expect(checks.map(({ status }) => status)).not.toContain('warn');
  });

  it('says "pass" only for a rule that was given and checked', () => {
    const given: Partial<Record<Check['label'], boolean>> = {
      Format: preset.formatUnstated !== true,
      Dimensions: preset.pixels !== undefined,
      'File size': preset.sizeKB !== undefined,
      Color: preset.color === 'colour',
      DPI: true,
      'File name': true,
    };
    for (const { label, status, wanted } of validate(preset, good(preset))) {
      expect([label, status]).toEqual([label, given[label] ? 'pass' : 'none']);
      expect(wanted === null, label).toBe(!given[label]);
    }

    // The same file, if nothing about the picture in it could be read.
    const blind = { format: 'pdf', width: null, height: null, hasColor: null, dpi: null };
    const checks = validate(preset, { ...good(preset), ...blind });
    for (const { label, status, actual } of checks) {
      if (!['Dimensions', 'Color', 'DPI'].includes(label)) continue;
      expect([label, status, actual]).toEqual([label, given[label] ? 'unknown' : 'none', null]);
    }
    const unread = checks.some(({ status }) => status === 'unknown');
    if (unread) expect(passes(checks)).toBe(false);
  });

  it('fails a file that doesn’t', () => {
    const { min, max } = byteRange(preset);
    const wrongFormat = preset.formatUnstated ? [] : ['Format'];
    expect(failed(preset, { format: 'gif' })).toEqual(wrongFormat);
    if (max !== Infinity) expect(failed(preset, { bytes: max + 1 })).toEqual(['File size']);
    if (min > 0) expect(failed(preset, { bytes: min - 1 })).toEqual(['File size']);
    if (preset.color === 'colour') expect(failed(preset, { hasColor: false })).toEqual(['Color']);
    if (preset.fileName) expect(failed(preset, { name: 'x.jpg' })).toEqual(['File name']);
    if (preset.pixels) {
      const checks = validate(preset, { ...good(preset), width: preset.pixels.maxWidth + 1 });
      // A preferred size only warns.
      expect(passes(checks)).toBe(preset.pixels.rule === 'preferred');
      expect(checks[1]?.status).toBe(preset.pixels.rule === 'preferred' ? 'warn' : 'fail');
    }
  });
});

describe('dimensions the preset does not ask for', () => {
  const size = (width: number, height: number) => ({ width, height });

  it('are any others, for fixed sizes', () => {
    const preset = read('ibps-signature.json');
    expect(outsidePixels(preset, size(140, 60))).toBe(false);
    expect(outsidePixels(preset, size(210, 90))).toBe(true);
  });

  it('are only those outside the range, where there is one', () => {
    const preset = read('upsc-signature.json');
    expect(outsidePixels(preset, size(500, 400))).toBe(false);
    expect(outsidePixels(preset, size(501, 400))).toBe(true);
  });

  it('do not exist where there is no pixel rule', () => {
    expect(outsidePixels({}, size(5, 5))).toBe(false);
  });
});

describe('the schema', () => {
  const preset = read('jee-main-photo.json');

  it.each([
    ['no source', { source: undefined }],
    ['an insecure source', { source: { title: 'x', url: 'http://example.org' } }],
    ['no date', { lastVerified: undefined }],
    ['an impossible date', { lastVerified: '2026-02-31' }],
    ['a date to come', { lastVerified: '2999-01-01' }],
    ['a misspelt field', { sizeKb: { max: 1 } }],
    ['sizes the wrong way round', { sizeKB: { min: 200, max: 10 } }],
  ])('rejects %s', (_, change) => {
    expect(presetSchema.safeParse({ ...preset, ...change }).success).toBe(false);
  });
});

it('has a source and a date for every print size', () => {
  for (const size of SIZES) {
    expect(sourceSchema.safeParse(size.source).success).toBe(true);
    expect(dateSchema.safeParse(size.lastVerified).success).toBe(true);
  }
});

it('counts a KB so that a file is within the rule either way', () => {
  expect(byteRange({ sizeKB: { min: 10, max: 200 } })).toEqual({ min: 10_240, max: 200_000 });
});

it('explains a file that looks big enough but isn’t, counted strictly', () => {
  const preset = read('jee-main-certificate.json');
  const check = validate(preset, { ...good(preset), bytes: 51_000 })[2];
  expect(check).toMatchObject({
    status: 'fail',
    actual: '51.0 KB (51,000 bytes)',
    wanted: '50–300 KB, which here means at least 51,200 bytes',
  });
});
