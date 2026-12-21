import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Codecs } from './image/codecs.ts';
import { loadAllModules } from './image/modules.test-helpers.ts';
import { limitsFor } from './registry.ts';
import { findImageMetadata } from './metadata.ts';
import { runPdfJob, type PdfContext } from './pdf/run.ts';
import { pdfLimitsFor, type PdfJob, type PdfResult } from './pdf/types.ts';

const modules = loadAllModules();
const codecs = new Codecs(modules);
const context: PdfContext = {
  modules,
  assets: new Map(),
  limits: { pdf: pdfLimitsFor(undefined), image: limitsFor(undefined) },
  onProgress: () => undefined,
  onThumbnail: () => undefined,
};

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const source = (name: string, folder = '') => ({
  file: new Blob([new Uint8Array(fixture(`${folder}${name}`))]),
  name,
});
const run = (job: PdfJob): Promise<PdfResult> => runPdfJob(job, context);

async function cleaned(name: string) {
  const result = await run({ kind: 'clean', source: source(name) });
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  const blob = result.files[0]?.blob;
  if (!blob) throw new Error('No file');
  return { bytes: new Uint8Array(await blob.arrayBuffer()), result, name: result.files[0]?.name };
}

describe('what a picture gives away', () => {
  test('lists the location, device and software of a phone photo', async () => {
    const found = await findImageMetadata(fixture('phone.jpg'));
    const labels = found.map(({ group, label }) => `${group}: ${label}`);
    expect(labels).toContain('Location: GPS position');
    expect(labels).toContain('Device: Camera maker');
    expect(found.find(({ label }) => label === 'Camera maker')?.value).toBe('SecretCamera');
  });

  test('finds nothing in a picture that has nothing', async () => {
    expect(await findImageMetadata(fixture('scene.jpg'))).toEqual([]);
    expect(await findImageMetadata(fixture('scene.png'))).toEqual([]);
  });

  test.each(['located.png', 'located.webp'])('%s has a location', async (name) => {
    const found = await findImageMetadata(fixture(name));
    expect(found.some(({ group }) => group === 'Location')).toBe(true);
  });
});

test('says that HEIC details can’t be listed', async () => {
  const found = await findImageMetadata(fixture('located.heic'));
  expect(found).toHaveLength(1);
  expect(found[0]?.value).toContain('removed when the picture is converted');
});

describe('cleaning a picture', () => {
  test.each(['phone.jpg', 'located.png', 'located.webp'])(
    '%s loses its details and keeps its pixels',
    async (name) => {
      const before = fixture(name);
      const { bytes } = await cleaned(name);
      expect(await findImageMetadata(bytes)).toEqual([]);
      const text = Buffer.from(bytes).toString('latin1');
      expect(text).not.toMatch(/SecretCamera|xmpmeta|eXIf/);
      // A turned photo keeps a block with the turn flag alone. Nothing else may be in it.
      if (name !== 'phone.jpg') expect(text).not.toContain('Exif\0');
      // Nothing was redrawn, so every pixel is the same.
      const format = name.endsWith('jpg') ? 'jpg' : name.endsWith('png') ? 'png' : 'webp';
      const a = (await codecs.decode(format, before)).raster;
      const b = (await codecs.decode(format, bytes)).raster;
      expect([b.width, b.height]).toEqual([a.width, a.height]);
      expect(Buffer.from(b.data).equals(Buffer.from(a.data))).toBe(true);
      expect(bytes.length).toBeLessThan(before.length);
    },
  );

  test('keeps a sideways photo upright, and says so', async () => {
    const { bytes, result } = await cleaned('phone.jpg');
    // The photo is stored turned (orientation 6). Without the flag it would show on its side.
    const orientation = (await import('exifr')).default.orientation(bytes);
    expect(await orientation).toBe(6);
    expect(result.warnings.join(' ')).toContain('turn flag');
    // Only the flag survives: no camera, no location, no thumbnail.
    expect(await findImageMetadata(bytes)).toEqual([]);
  });

  test('says what to do for a format it can’t clean in place', async () => {
    const result = await run({ kind: 'clean', source: source('located.heic') });
    expect(result).toMatchObject({ ok: false, code: 'unsupported' });
    if (!result.ok) expect(result.message).toContain('image converter');
  });
});

describe('PDF information', () => {
  test('inspect lists title, author and dates, and clean empties them', async () => {
    const info = await run({ kind: 'inspect', source: source('text.pdf', 'pdf/') });
    if (!info.ok) throw new Error(info.message);
    const labels = (info.found ?? []).map(({ label }) => label);
    expect(labels).toContain('Title');
    expect(labels).toContain('Author');
    expect(info.found?.find(({ label }) => label === 'Author')?.value).toBe('SecretAuthor');

    const result = await run({ kind: 'clean', source: source('text.pdf', 'pdf/') });
    if (!result.ok) throw new Error(result.message);
    const bytes = new Uint8Array((await result.files[0]?.blob.arrayBuffer()) ?? new ArrayBuffer(0));
    const text = Buffer.from(bytes).toString('latin1');
    expect(text).not.toMatch(
      /SecretAuthor|SecretTitle|\/Producer|\/CreationDate|\/ModDate|\/Metadata/,
    );
    const again = await run({
      kind: 'inspect',
      source: { file: new Blob([bytes]), name: 'text-clean.pdf' },
    });
    expect(again).toMatchObject({ ok: true, found: [] });
  });
});
