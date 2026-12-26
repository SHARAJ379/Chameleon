import { readFileSync } from 'node:fs';
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, test } from 'vitest';
import { loadAllModules } from '../image/modules.test-helpers.ts';
import { limitsFor } from '../registry.ts';
import { runPdfJob, type PdfContext } from './run.ts';
import { pdfLimitsFor, type PageRef, type PdfDone, type PdfJob, type PdfSource } from './types.ts';

/*
 * PDFs as other programs write them: Chrome, LibreOffice's Writer, Calc and Impress, and LaTeX.
 * Tools that draw pages are tested on them in a browser, in e2e/real-pdfs.spec.ts.
 */
const FILES = [
  ['chrome.pdf', 1],
  ['excel.pdf', 7],
  ['latex.pdf', 3],
  ['slides.pdf', 12],
  ['word.pdf', 3],
] as const;

const context: PdfContext = {
  modules: loadAllModules(),
  assets: new Map(),
  limits: { pdf: pdfLimitsFor(undefined), image: limitsFor(undefined) },
  onProgress: () => undefined,
  onThumbnail: () => undefined,
};

const bytes = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/pdf/real/${name}`, import.meta.url)));
const source = (name: string): PdfSource => ({ file: new Blob([bytes(name)]), name });

async function run(job: PdfJob): Promise<PdfDone> {
  const result = await runPdfJob(job, context);
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
  return result;
}

async function pagesOf(done: PdfDone, at = 0, password?: string): Promise<number> {
  const blob = done.files[at]?.blob;
  if (blob === undefined) throw new Error('No file');
  const data = new Uint8Array(await blob.arrayBuffer());
  return (await PDFDocument.load(data, password === undefined ? {} : { password })).getPageCount();
}

// A transparent PNG, for the signature and the picture watermark.
const PNG = new Uint8Array(readFileSync(new URL('../fixtures/cutout.png', import.meta.url)));
const BOX = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };

describe.each(FILES)('%s', (name, pages) => {
  test('opens, and shows and removes its hidden details', async () => {
    expect((await run({ kind: 'info', source: source(name) })).pages).toBe(pages);
    expect((await run({ kind: 'inspect', source: source(name) })).found).toBeDefined();
    expect(await pagesOf(await run({ kind: 'clean', source: source(name) }))).toBe(pages);
  });

  test('merges, splits and turns', async () => {
    const all = Array.from({ length: pages }, (_, page) => ({
      source: 0,
      page,
      rotate: 0 as const,
    }));
    const layout = { size: 'fit' as const, margin: 0 };
    const build = (sources: PdfSource[], outputs: { name: string; pages: PageRef[] }[]) =>
      run({ kind: 'build', sources, outputs, layout });
    const twice = [...all, ...all.map((ref) => ({ ...ref, source: 1 }))];
    const merged = await build([source(name), source(name)], [{ name: 'a.pdf', pages: twice }]);
    expect(await pagesOf(merged)).toBe(pages * 2);
    const single = all.map((ref, i) => ({ name: `${String(i)}.pdf`, pages: [ref] }));
    const split = await build([source(name)], single);
    expect(split.files).toHaveLength(pages);
    expect(await pagesOf(split, pages - 1)).toBe(1);
    const turned = all.map((ref) => ({ ...ref, rotate: 90 as const }));
    const rotated = await build([source(name)], [{ name: 'r.pdf', pages: turned }]);
    expect(await pagesOf(rotated)).toBe(pages);
  });

  test('compresses lightly, and pads', async () => {
    const light = await run({
      kind: 'compress',
      source: source(name),
      mode: 'light',
      targetBytes: null,
    });
    expect(await pagesOf(light)).toBe(pages);
    const size = bytes(name).length;
    const padded = await run({
      kind: 'pad',
      source: source(name),
      min: size + 10_000,
      max: size + 100_000,
    });
    expect(padded.files[0]?.blob.size).toBeGreaterThanOrEqual(size + 10_000);
  });

  test('signs, numbers, watermarks and crops', async () => {
    const jobs: PdfJob[] = [
      { kind: 'sign', source: source(name), png: PNG, placements: [{ page: 0, box: BOX }] },
      {
        kind: 'numbers',
        source: source(name),
        position: 'bottom-center',
        format: 'page-n-of-total',
        start: 1,
        range: '',
        size: 11,
      },
      ...[{ text: 'DRAFT' }, { png: PNG }].map((content) => ({
        kind: 'watermark' as const,
        source: source(name),
        content,
        opacity: 0.3,
        rotation: 45,
        layout: 'tiled' as const,
        range: '',
        size: 40,
      })),
      { kind: 'crop', source: source(name), boxes: [{ page: null, box: BOX }] },
    ];
    for (const job of jobs) expect(await pagesOf(await run(job)), job.kind).toBe(pages);
  });

  test('locks with a password, and unlocks again', async () => {
    const locked = await run({
      kind: 'protect',
      source: source(name),
      password: 'open-sesame',
      ownerPassword: '',
      allowPrinting: true,
      allowCopying: true,
    });
    const file = locked.files[0]?.blob;
    if (file === undefined) throw new Error('No file');
    const open = await run({
      kind: 'unlock',
      source: { file, name, password: 'open-sesame' },
    });
    expect(await pagesOf(open)).toBe(pages);
  });
});

describe('the text of real PDFs', () => {
  const read = async (name: string) => {
    const done = await run({ kind: 'text', source: source(name), format: 'txt' });
    return { text: (await done.files[0]?.blob.text()) ?? '', warnings: done.warnings.join(' ') };
  };
  const JOINING = /letters join/;

  test('keeps the spaces between words and scripts', async () => {
    const { text, warnings } = await read('word.pdf');
    expect(text).toContain('Internship report ಕನ್ನಡ हिन्दी');
    expect(text).toContain('files on the device. ಉ');
    expect(text).toContain('हिन्दी, café, ₹500 – “quotes”.');
    expect(warnings).toMatch(JOINING);
  });

  test('has no control characters', async () => {
    for (const [name] of FILES) expect((await read(name)).text).not.toMatch(/[^\P{Cc}\s]/u);
  });

  test('reads the others, with no warning about scripts', async () => {
    for (const [name, line] of [
      ['chrome.pdf', 'Total 500 rupees'],
      ['excel.pdf', '45 Item 45'],
      ['latex.pdf', 'Text here.'],
      ['slides.pdf', '• Point two ₹'],
    ] as const) {
      const { text, warnings } = await read(name);
      expect(text).toContain(line);
      expect(warnings).not.toMatch(JOINING);
    }
  });
});
