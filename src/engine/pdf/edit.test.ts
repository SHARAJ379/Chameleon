import { readFileSync } from 'node:fs';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  degrees,
} from '@cantoo/pdf-lib';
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

const latin = async (result: PdfResult) => {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  const blob = result.files[0]?.blob;
  if (!blob) throw new Error('No file');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes, text: Buffer.from(bytes).toString('latin1') };
};

describe('protect', () => {
  const protect = (password: string, extra: Partial<Extract<PdfJob, { kind: 'protect' }>> = {}) =>
    runPdfJob(
      {
        kind: 'protect',
        source: sourceOf(fixture('text.pdf'), 'text.pdf'),
        password,
        ownerPassword: '',
        allowPrinting: true,
        allowCopying: false,
        ...extra,
      },
      context,
    );

  test('locks the file with AES-256, and says so', async () => {
    const result = await protect('s3cret');
    const { bytes, text } = await latin(result);
    // The encryption dictionary, read back from the saved file.
    expect(text).toMatch(/\/V 5\b/);
    expect(text).toMatch(/\/R 6\b/);
    expect(text).toContain('/AESV3');
    expect(text).not.toMatch(/\/(RC4|AESV2)\b/);
    if (!result.ok) return;
    expect(result.files[0]?.name).toBe('text-protected.pdf');
    expect(result.warnings.join(' ')).toContain('AES-256');
    expect(result.warnings.join(' ')).toContain('digital signature');
    await expect(PDFDocument.load(bytes)).rejects.toThrow(/encrypted/i);
    await expect(PDFDocument.load(bytes, { password: 'wrong' })).rejects.toThrow();
    const open = await PDFDocument.load(bytes, { password: 's3cret' });
    expect(open.getPageCount()).toBe(3);
  });

  test('wants a password', async () => {
    expect((await protect('')).ok).toBe(false);
  });

  test('locks a file that was already locked, with the new password', async () => {
    const result = await runPdfJob(
      {
        kind: 'protect',
        source: { ...sourceOf(fixture('locked.pdf'), 'locked.pdf'), password: 'open-sesame' },
        password: 'new-one',
        ownerPassword: 'owner-one',
        allowPrinting: false,
        allowCopying: false,
      },
      context,
    );
    const { bytes } = await latin(result);
    await expect(PDFDocument.load(bytes, { password: 'open-sesame' })).rejects.toThrow();
    expect((await PDFDocument.load(bytes, { password: 'new-one' })).getPageCount()).toBeGreaterThan(
      0,
    );
  });
});

describe('unlock', () => {
  const unlock = (password?: string, name = 'locked.pdf') =>
    runPdfJob(
      {
        kind: 'unlock',
        source: {
          ...sourceOf(fixture(name), name),
          ...(password === undefined ? {} : { password }),
        },
      },
      context,
    );

  test('opens the file for good when the password is right', async () => {
    const { bytes, text } = await latin(await unlock('open-sesame'));
    expect(text).not.toContain('/Encrypt');
    // No password at all is needed now.
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
  });

  test('says when the password is wrong, and never tries another', async () => {
    const wrong = await unlock('nope');
    expect(wrong).toMatchObject({ ok: false, code: 'locked' });
    if (!wrong.ok) expect(wrong.message).toContain('doesn’t open');
    const none = await unlock();
    expect(none).toMatchObject({ ok: false });
  });

  test('has nothing to do for a file that needs no password', async () => {
    const result = await unlock('anything', 'text.pdf');
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toContain('nothing to unlock');
  });
});

describe('metadata on export', () => {
  /** A PDF with every kind of metadata, as another program might write it. */
  async function labelled(): Promise<Uint8Array> {
    const doc = await PDFDocument.create({ updateMetadata: false });
    doc.addPage([400, 600]);
    doc.setTitle('Secret Title');
    doc.setAuthor('Secret Author');
    doc.setCreator('Secret Creator');
    doc.setProducer('Secret Producer');
    doc.setSubject('Secret Subject');
    doc.setKeywords(['secret-keyword']);
    doc.setCreationDate(new Date('2020-01-02T03:04:05Z'));
    doc.setModificationDate(new Date('2021-02-03T04:05:06Z'));
    const xmp =
      '<?xpacket begin?><x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:creator>SecretXmp</dc:creator></x:xmpmeta>';
    const stream = doc.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' });
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
    return doc.save();
  }

  const crop = async (keepMetadata?: boolean) =>
    latin(
      await runPdfJob(
        {
          kind: 'crop',
          source: sourceOf(await labelled(), 'labelled.pdf'),
          boxes: [{ page: null, box: { x: 0, y: 0, width: 1, height: 1 } }],
          ...(keepMetadata === undefined ? {} : { keepMetadata }),
        },
        context,
      ),
    );

  test('is removed unless the user keeps it, leaving the Info dictionary and XMP empty', async () => {
    const { bytes, text } = await crop();
    for (const word of ['Secret', 'xmpmeta', 'secret-keyword', '2020', '2021']) {
      expect(text).not.toContain(word);
    }
    for (const key of [
      '/Title',
      '/Author',
      '/Creator',
      '/Producer',
      '/Subject',
      '/Keywords',
      '/CreationDate',
      '/ModDate',
      '/Metadata',
    ]) {
      expect(text).not.toContain(key);
    }
    // Read back with the library too: it has no Info dictionary and no XMP stream to read.
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getTitle()).toBeUndefined();
    expect(doc.getAuthor()).toBeUndefined();
    expect(doc.getProducer()).toBeUndefined();
    expect(doc.getCreationDate()).toBeUndefined();
    expect(doc.getModificationDate()).toBeUndefined();
    expect(doc.catalog.has(PDFName.of('Metadata'))).toBe(false);
    // The library may leave an Info dictionary behind, but it has nothing in it.
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    expect(info === undefined || (info instanceof PDFDict && info.keys().length === 0)).toBe(true);
  });

  test('keeps the original values, untouched, when the user asks', async () => {
    const { text, bytes } = await crop(true);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getTitle()).toBe('Secret Title');
    expect(doc.getAuthor()).toBe('Secret Author');
    // The library didn't stamp its own name or today's date over them.
    expect(doc.getProducer()).toBe('Secret Producer');
    expect(doc.getModificationDate()?.toISOString()).toBe('2021-02-03T04:05:06.000Z');
    expect(text).not.toContain('pdf-lib');
    expect(text).toContain('xmpmeta');
  });
});

describe('PDF to text', () => {
  const read = (name: string, format: 'txt' | 'md') =>
    runPdfJob({ kind: 'text', source: sourceOf(fixture(name), name), format }, context);

  test('reads the text of every page', async () => {
    const result = await read('text.pdf', 'txt');
    if (!result.ok) throw new Error(result.message);
    const text = await result.files[0]?.blob.text();
    expect(result.files[0]?.name).toBe('text.txt');
    for (const page of ['Page 1', 'Page 2', 'Page 3']) expect(text).toContain(page);
  });

  test('says plainly that a scan has no text, and points to OCR', async () => {
    const result = await read('scanned.pdf', 'txt');
    expect(result).toMatchObject({ ok: false, code: 'no-text' });
    if (!result.ok) {
      expect(result.message).toContain('no text');
      expect(result.message).toContain('OCR');
    }
  });

  test('Markdown marks the big lines as headings and bullets as lists, and says it is a guess', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 600]);
    const put = (text: string, y: number, size: number) => {
      page.drawText(text, { x: 40, y, size, font });
    };
    put('Annual report', 540, 30);
    put('Overview', 490, 20);
    put('This year went well and the numbers show it clearly.', 460, 11);
    put('Sales grew in every region and costs stayed flat.', 446, 11);
    put('- first point', 400, 11);
    put('- second point', 386, 11);
    const source = sourceOf(new Uint8Array(await doc.save()), 'report.pdf');
    const result = await runPdfJob({ kind: 'text', source, format: 'md' }, context);
    if (!result.ok) throw new Error(result.message);
    const text = (await result.files[0]?.blob.text()) ?? '';
    expect(text).toContain('# Annual report');
    expect(text).toContain('## Overview');
    expect(text).toContain('This year went well and the numbers show it clearly. Sales grew');
    expect(text).toContain('- first point');
    expect(result.warnings.join(' ')).toContain('guessed');
    expect(result.files[0]?.name).toBe('report.md');
  });
});
