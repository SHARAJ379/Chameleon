import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, test } from 'vitest';
import { loadAllModules } from '../image/modules.test-helpers.ts';
import { limitsFor } from '../registry.ts';
import { runPdfJob, type PdfContext } from './run.ts';
import { pdfLimitsFor, type PdfDone, type PdfJob } from './types.ts';

const context: PdfContext = {
  modules: loadAllModules(),
  assets: new Map(),
  limits: { pdf: pdfLimitsFor(undefined), image: limitsFor(undefined) },
  onProgress: () => undefined,
  onThumbnail: () => undefined,
};
// What the JEE Main certificate asks for: 50 to 300 KB, whichever size a KB is.
const RANGE = { min: 50 * 1024, max: 300 * 1000 };

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/pdf/${name}`, import.meta.url)));
const sourceOf = (bytes: Uint8Array) => ({
  file: new Blob([new Uint8Array(bytes)]),
  name: 'a.pdf',
});
const pad = (bytes: Uint8Array, range = RANGE) =>
  runPdfJob({ kind: 'pad', source: sourceOf(bytes), ...range }, context);

async function done(job: PdfJob): Promise<PdfDone> {
  const result = await runPdfJob(job, context);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

async function padded(bytes: Uint8Array, range = RANGE): Promise<Uint8Array<ArrayBuffer>> {
  const { files } = await done({ kind: 'pad', source: sourceOf(bytes), ...range });
  return new Uint8Array((await files[0]?.blob.arrayBuffer()) ?? new ArrayBuffer(0));
}

/** What a person would notice: the text, as pdf.js reads it, the page sizes and the details. */
async function seen(bytes: Uint8Array) {
  const text = await done({ kind: 'text', source: sourceOf(bytes), format: 'txt' });
  const { pages, sizes, found } = await done({ kind: 'info', source: sourceOf(bytes) });
  return { text: await text.files[0]?.blob.text(), pages, sizes, found };
}

describe('adding filler', () => {
  test('reaches the minimum, and leaves the pages, text and details as they were', async () => {
    const before = fixture('text.pdf');
    expect(before.length).toBeLessThan(RANGE.min);
    const after = await padded(before);
    expect(after.length).toBeGreaterThanOrEqual(RANGE.min);
    expect(after.length).toBeLessThan(RANGE.min * 1.05);
    expect(await seen(after)).toEqual(await seen(before));
  });

  test('goes inside the document, and nothing comes after its end', async () => {
    const after = await padded(fixture('text.pdf'));
    expect(Buffer.from(after).toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
    const doc = await PDFDocument.load(after);
    const filler = doc.catalog.lookup(PDFName.of('ChameleonFiller'));
    if (!(filler instanceof PDFRawStream)) throw new Error('No filler');
    expect(Buffer.from(filler.getContents()).toString()).toMatch(/^Empty filler, added so/);
  });

  test.each([
    ['one exact size', 60_000, 60_000],
    ['a size just over the file', 0, 0],
    ['a large size', 5_000_000, 6_000_000],
  ])('reaches %s', async (_, min, max) => {
    const before = fixture('text.pdf');
    const range = min === 0 ? { min: before.length + 1, max: before.length + 2000 } : { min, max };
    const { length } = await padded(before, range);
    expect(length).toBeGreaterThanOrEqual(range.min);
    expect(length).toBeLessThanOrEqual(range.max);
  });

  test.each(['locked.pdf', 'restricted.pdf'])('leaves %s alone', async (name) => {
    expect(await pad(fixture(name))).toMatchObject({ ok: false, code: 'locked' });
  });

  test.each(['in the field', 'on its own'])(
    'leaves a signed PDF alone, signature %s',
    async (how) => {
      const doc = await PDFDocument.create();
      const page = doc.addPage([300, 400]);
      const signature = doc.context.obj({ Type: 'Sig', ByteRange: [0, 10, 20, 10] });
      const value = how === 'on its own' ? doc.context.register(signature) : signature;
      const field = doc.context.register(doc.context.obj({ FT: 'Sig', V: value }));
      page.node.set(PDFName.of('Annots'), doc.context.obj([field]));
      doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: [field], SigFlags: 3 }));
      const result = await pad(await doc.save({ updateFieldAppearances: false }));
      expect(result).toMatchObject({ ok: false, code: 'unsupported' });
      if (!result.ok) expect(result.message).toContain('digital signature');
    },
  );
});
