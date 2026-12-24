import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFRawStream, degrees } from '@cantoo/pdf-lib';
import { describe, expect, test } from 'vitest';
import { Codecs } from '../image/codecs.ts';
import { isProgressive, loadAllModules } from '../image/modules.test-helpers.ts';
import { createRaster } from '../image/raster.ts';
import { limitsFor } from '../registry.ts';
import { parseRanges } from './build.ts';
import { runPdfJob, type PdfContext } from './run.ts';
import {
  pdfLimitsFor,
  type PdfDone,
  type PdfJob,
  type PdfResult,
  type PdfSource,
} from './types.ts';

const context: PdfContext = {
  modules: loadAllModules(),
  assets: new Map(),
  limits: { pdf: pdfLimitsFor(undefined), image: limitsFor(undefined) },
  onProgress: () => undefined,
  onThumbnail: () => undefined,
};

const bytes = (name: string) => readFileSync(new URL(`../fixtures/pdf/${name}`, import.meta.url));
const source = (name: string, password?: string): PdfSource => ({
  file: new Blob([new Uint8Array(bytes(name))]),
  name,
  ...(password === undefined ? {} : { password }),
});

const run = (job: PdfJob) => runPdfJob(job, context);

function ok(result: PdfResult): PdfDone {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

async function open(result: PdfResult, at = 0) {
  const blob = ok(result).files[at]?.blob;
  if (blob === undefined) throw new Error('No file');
  const data = new Uint8Array(await blob.arrayBuffer());
  return { data, doc: await PDFDocument.load(data, { updateMetadata: false }) };
}

const pagesOf = (at: number, ...pages: number[]) =>
  pages.map((page) => ({ source: at, page, rotate: 0 as const }));

const build = (sources: PdfSource[], outputs: Extract<PdfJob, { kind: 'build' }>['outputs']) =>
  run({ kind: 'build', sources, outputs, layout: { size: 'fit', margin: 0 } });

describe('opening', () => {
  test.each([
    ['text.pdf', 3],
    ['long.pdf', 120],
    ['restricted.pdf', 3],
    ['scanned.pdf', 1],
  ])('%s has %i pages', async (name, pages) => {
    expect(ok(await run({ kind: 'info', source: source(name) })).pages).toBe(pages);
  });

  test('says how large each page looks and what the file hides, before anything is drawn', async () => {
    const { sizes, found } = ok(await run({ kind: 'info', source: source('text.pdf') }));
    expect(sizes).toHaveLength(3);
    expect(sizes?.[0]?.height).toBeGreaterThan(sizes?.[0]?.width ?? Infinity);
    expect(found?.map(({ value }) => value)).toContain('SecretAuthor');

    const doc = await PDFDocument.create();
    doc.addPage([300, 500]).setRotation(degrees(90));
    const turned = new File([new Uint8Array(await doc.save())], 'turned.pdf');
    const info = ok(await run({ kind: 'info', source: { file: turned, name: 'turned.pdf' } }));
    expect(info.sizes).toEqual([{ width: 500, height: 300 }]);
  });

  test('asks for a password, rejects a wrong one and accepts the right one', async () => {
    const info = (password?: string) =>
      run({ kind: 'info', source: source('locked.pdf', password) });
    expect(await info()).toMatchObject({ code: 'locked' });
    expect(await info('wrong')).toMatchObject({ code: 'locked' });
    expect(ok(await info('open-sesame')).pages).toBe(3);
  });

  test.each(['corrupt.pdf', 'truncated.pdf'])('reports %s as damaged', async (name) => {
    expect(await run({ kind: 'info', source: source(name) })).toMatchObject({ code: 'corrupt' });
  });

  test('refuses more pages than the device can handle', async () => {
    const small = { ...context, limits: { ...context.limits, pdf: { bytes: 1e8, pages: 100 } } };
    const result = await runPdfJob({ kind: 'info', source: source('long.pdf') }, small);
    expect(result).toMatchObject({ code: 'too-large' });
  });
});

describe('building', () => {
  test('merges and reorders, without the old metadata', async () => {
    const result = await build(
      [source('text.pdf'), source('photo.pdf')],
      [{ name: 'a.pdf', pages: [...pagesOf(1, 1), ...pagesOf(0, 2, 0)] }],
    );
    const { data, doc } = await open(result);
    expect(doc.getPageCount()).toBe(3);
    expect(Buffer.from(data).includes('SecretAuthor')).toBe(false);
  });

  test('splits into several files with a ZIP, and turns pages', async () => {
    const result = await build(
      [source('text.pdf')],
      [
        { name: 'a.pdf', pages: [{ source: 0, page: 0, rotate: 270 }] },
        { name: 'b.pdf', pages: pagesOf(0, 1, 2) },
      ],
    );
    expect((await open(result)).doc.getPage(0).getRotation().angle).toBe(270);
    expect((await open(result, 1)).doc.getPageCount()).toBe(2);
    expect(ok(result).zip).not.toBeNull();
  });

  test('says that a copy of a locked PDF has no password', async () => {
    const result = await build(
      [source('locked.pdf', 'open-sesame')],
      [{ name: 'a.pdf', pages: pagesOf(0, 0) }],
    );
    expect(ok(result).warnings.join()).toContain('not password protected');
    expect((await open(result)).doc.isEncrypted).toBe(false);
  });

  test('stores a large picture the thorough way, because a PDF should stay small', async () => {
    const raster = createRaster(1640, 1230);
    raster.data.fill(200);
    const jpg = await new Codecs(context.modules).encode('jpg', raster, 80, { quick: true });
    const photo = { file: new Blob([new Uint8Array(jpg)]), name: 'photo.jpg' };
    const { doc } = await open(await build([photo], [{ name: 'a.pdf', pages: pagesOf(0, 0) }]));
    const pictures = doc.context
      .enumerateIndirectObjects()
      .flatMap(([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image')
          ? [isProgressive(object.getContents())]
          : [],
      );
    expect(pictures).toEqual([true]);
  });

  test('reads page ranges', () => {
    expect(parseRanges('1-3, 5, 8-', 9)).toEqual([[0, 1, 2], [4], [7, 8]]);
    for (const wrong of ['', '0', '4-2', '10', 'a', '1,,2']) {
      expect(() => parseRanges(wrong, 9)).toThrow('isn’t a page range');
    }
  });
});

describe('light compression', () => {
  const compress = (name: string, targetBytes: number | null) =>
    run({ kind: 'compress', source: source(name), mode: 'light', targetBytes });

  test('shrinks the pictures and keeps text and links', async () => {
    const { data, doc } = await open(await compress('photo.pdf', null));
    expect(data.length).toBeLessThan(bytes('photo.pdf').length / 2);
    expect(doc.getPage(0).node.has(PDFName.of('Annots'))).toBe(true);
    expect(doc.getPage(0).node.Resources()?.has(PDFName.of('Font'))).toBe(true);
    expect(Buffer.from(data).includes('SecretAuthor')).toBe(false);
  });

  test('reaches a target size, or says it can’t', async () => {
    expect((await open(await compress('photo.pdf', 40_000))).data.length).toBeLessThanOrEqual(
      40_000,
    );
    expect(await compress('photo.pdf', 1000)).toMatchObject({ code: 'target-unreachable' });
  });

  test('keeps the original when it can’t do better', async () => {
    const result = await compress('text.pdf', null);
    const { data } = await open(result);
    expect(data.length).toBeLessThanOrEqual(bytes('text.pdf').length);
  });
});

test('pictures become pages', async () => {
  const picture = new Uint8Array(readFileSync(new URL('../fixtures/scene.heic', import.meta.url)));
  const result = await run({
    kind: 'build',
    sources: [{ file: new Blob([picture]), name: 'scene.heic' }],
    outputs: [{ name: 'a.pdf', pages: pagesOf(0, 0) }],
    layout: { size: 'a4', margin: 36 },
  });
  expect((await open(result)).doc.getPage(0).getWidth()).toBeCloseTo(841.89);
});
