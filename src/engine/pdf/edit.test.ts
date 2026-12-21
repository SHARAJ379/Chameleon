import { readFileSync } from 'node:fs';
import { PDFArray, PDFDocument, PDFName, PDFRawStream, degrees } from '@cantoo/pdf-lib';
import { unzlibSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { Codecs } from '../image/codecs.ts';
import { loadAllModules } from '../image/modules.test-helpers.ts';
import { limitsFor } from '../registry.ts';
import { runPdfJob, type PdfContext } from './run.ts';
import { pdfLimitsFor, type PdfJob, type PdfResult, type PdfSource } from './types.ts';

const modules = loadAllModules();
const context: PdfContext = {
  modules,
  assets: new Map(),
  limits: { pdf: pdfLimitsFor(undefined), image: limitsFor(undefined) },
  onProgress: () => undefined,
  onThumbnail: () => undefined,
};

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/pdf/${name}`, import.meta.url)));
const sourceOf = (bytes: Uint8Array, name = 'in.pdf'): PdfSource => ({
  file: new Blob([new Uint8Array(bytes)]),
  name,
});

async function pdfWith(...turns: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const turn of turns) doc.addPage([400, 600]).setRotation(degrees(turn));
  return doc.save();
}

/** A transparent PNG with one opaque dot. */
async function png(): Promise<Uint8Array<ArrayBuffer>> {
  const data = new Uint8ClampedArray(20 * 10 * 4);
  data.set([0, 0, 0, 255], 4 * (5 * 20 + 5));
  const out = await new Codecs(modules).encode('png', { data, width: 20, height: 10 }, 100);
  return new Uint8Array(out);
}

async function run(job: PdfJob) {
  const result: PdfResult = await runPdfJob(job, context);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  const blob = result.files[0]?.blob;
  if (!blob) throw new Error('No file');
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  return { doc, warnings: result.warnings, name: result.files[0]?.name ?? '' };
}

/** The hex PDF writes a standard font's text as. */
const hex = (text: string) => `<${Buffer.from(text, 'latin1').toString('hex').toUpperCase()}>`;

/** All the drawing instructions of a page, as text. */
function contents(doc: PDFDocument, index: number): string {
  const entry = doc.getPage(index).node.Contents();
  const list = entry instanceof PDFArray ? entry.asArray() : entry ? [entry] : [];
  return list
    .map((item) => doc.context.lookup(item))
    .filter((item): item is PDFRawStream => item instanceof PDFRawStream)
    .map((stream) => {
      const raw = stream.getContents();
      try {
        return Buffer.from(unzlibSync(raw)).toString('latin1');
      } catch {
        return Buffer.from(raw).toString('latin1');
      }
    })
    .join('\n');
}

describe('page numbers', () => {
  test('numbers the chosen pages, from the start number', async () => {
    const { doc, name } = await run({
      kind: 'numbers',
      source: sourceOf(fixture('text.pdf'), 'text.pdf'),
      position: 'bottom-center',
      format: 'page-n-of-total',
      start: 5,
      range: '2-3',
      size: 12,
    });
    expect(name).toBe('text-numbered.pdf');
    expect(doc.getPageCount()).toBe(3);
    expect(contents(doc, 0)).not.toContain(hex('Page 5'));
    expect(contents(doc, 1)).toContain(hex('Page 5 of 7'));
    expect(contents(doc, 2)).toContain(hex('Page 6 of 7'));
  });

  test('refuses a range outside the document', async () => {
    const result = await runPdfJob(
      {
        kind: 'numbers',
        source: sourceOf(fixture('text.pdf')),
        position: 'top-left',
        format: 'n',
        start: 1,
        range: '9',
        size: 12,
      },
      context,
    );
    expect(result.ok).toBe(false);
  });
});

describe('watermark', () => {
  test('text goes on every page, with the opacity set', async () => {
    const { doc } = await run({
      kind: 'watermark',
      source: sourceOf(fixture('text.pdf')),
      content: { text: 'DRAFT' },
      opacity: 0.25,
      rotation: 45,
      layout: 'single',
      range: '',
      size: 60,
    });
    for (let i = 0; i < 3; i++) expect(contents(doc, i)).toContain(hex('DRAFT'));
    const states = doc.getPage(0).node.Resources()?.get(PDFName.of('ExtGState'));
    expect(JSON.stringify(states?.toString())).toContain('0.25');
  });

  test('tiled repeats the mark', async () => {
    const { doc } = await run({
      kind: 'watermark',
      source: sourceOf(await pdfWith(0)),
      content: { text: 'X' },
      opacity: 0.5,
      rotation: 0,
      layout: 'tiled',
      range: '',
      size: 20,
    });
    expect(contents(doc, 0).split(hex('X')).length).toBeGreaterThan(10);
  });

  test('an image watermark is embedded', async () => {
    const { doc } = await run({
      kind: 'watermark',
      source: sourceOf(await pdfWith(0)),
      content: { png: await png() },
      opacity: 0.4,
      rotation: 0,
      layout: 'single',
      range: '',
      size: 80,
    });
    const images = doc.context
      .enumerateIndirectObjects()
      .filter(
        ([, o]) =>
          o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
      );
    expect(images.length).toBeGreaterThan(0);
  });

  test('says so when the text can’t be drawn', async () => {
    const result = await runPdfJob(
      {
        kind: 'watermark',
        source: sourceOf(await pdfWith(0)),
        content: { text: '草稿' },
        opacity: 0.5,
        rotation: 0,
        layout: 'single',
        range: '',
        size: 40,
      },
      context,
    );
    expect(result.ok).toBe(false);
  });
});

describe('crop', () => {
  test('crops every page to the box', async () => {
    const { doc } = await run({
      kind: 'crop',
      source: sourceOf(await pdfWith(0, 0)),
      boxes: [{ page: null, box: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 } }],
    });
    for (const i of [0, 1]) {
      expect(doc.getPage(i).getCropBox()).toEqual({ x: 100, y: 150, width: 200, height: 150 });
    }
  });

  test('one page can differ from the rest', async () => {
    const { doc } = await run({
      kind: 'crop',
      source: sourceOf(await pdfWith(0, 0)),
      boxes: [
        { page: null, box: { x: 0, y: 0, width: 0.5, height: 0.5 } },
        { page: 1, box: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } },
      ],
    });
    expect(doc.getPage(0).getCropBox()).toEqual({ x: 0, y: 300, width: 200, height: 300 });
    expect(doc.getPage(1).getCropBox()).toEqual({ x: 200, y: 0, width: 200, height: 300 });
  });

  test.each([90, 180, 270])('follows a page turned %i degrees', async (turn) => {
    // Keep the top left quarter of what is shown.
    const { doc } = await run({
      kind: 'crop',
      source: sourceOf(await pdfWith(turn)),
      boxes: [{ page: null, box: { x: 0, y: 0, width: 0.5, height: 0.5 } }],
    });
    // Worked out by turning the page by hand: where the shown top left lies on the unturned page.
    const expected = {
      90: { x: 0, y: 0, width: 200, height: 300 },
      180: { x: 200, y: 0, width: 200, height: 300 },
      270: { x: 200, y: 300, width: 200, height: 300 },
    }[turn as 90 | 180 | 270];
    expect(doc.getPage(0).getCropBox()).toEqual(expected);
  });
});

describe('sign', () => {
  test('flattens the signature onto the chosen pages only', async () => {
    const { doc, warnings } = await run({
      kind: 'sign',
      source: sourceOf(fixture('text.pdf')),
      png: await png(),
      placements: [{ page: 1, box: { x: 0.1, y: 0.8, width: 0.3, height: 0.1 } }],
    });
    expect(contents(doc, 1)).toMatch(/\bDo\b/);
    expect(contents(doc, 0)).not.toMatch(/\bDo\b/);
    expect(warnings.join(' ')).toMatch(/not a certified/);
  });

  test('wants a placement', async () => {
    const result = await runPdfJob(
      { kind: 'sign', source: sourceOf(fixture('text.pdf')), png: await png(), placements: [] },
      context,
    );
    expect(result.ok).toBe(false);
  });
});
