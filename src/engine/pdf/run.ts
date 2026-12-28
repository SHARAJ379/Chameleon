import { PDFDocument } from '@cantoo/pdf-lib';
import { zipSync, type Zippable } from 'fflate';
import { Codecs } from '../image/codecs.ts';
import { adjust, type Raster } from '../image/raster.ts';
import type { Modules } from '../image/wasm.ts';
import { detectFormat } from '../image/inspect.ts';
import type { Limits } from '../registry.ts';
import { Failure } from '../types.ts';
import { buildPdfs, checkPdf } from './build.ts';
import { runEdit, frameOf } from './edit.ts';
import { compressPictures, LIGHT_LEVELS, stripExtras } from './compress.ts';
import { openPdf, type Opened } from './open.ts';
import { padPdf } from './pad.ts';
import { openRenderer, type PdfAssets, type Renderer, type TextRun } from './render.ts';
import { layoutText, SHAPED_SCRIPTS } from './text.ts';
import { CannotClean, cleanImage, findImageMetadata } from '../metadata.ts';
import { findPdfMetadata } from './metadata.ts';
import { isPdf, stripPdf } from './build.ts';
import type { OutputFile, PdfDone, PdfJob, PdfLimits, PdfResult, PdfSource } from './types.ts';

export interface PdfContext {
  modules: Modules;
  assets: PdfAssets;
  limits: { pdf: PdfLimits; image: Limits };
  onProgress: (fraction: number) => void;
  onThumbnail: (page: number, blob: Blob) => void;
}

const PDF = 'application/pdf';
/** Dots per inch and JPG quality, tried in order until the target size is reached. */
const STRONG_LEVELS = [
  [130, 70],
  [110, 60],
  [96, 50],
  [72, 40],
  [60, 30],
] as const;
const THUMBNAIL_SIDE = 220;

export async function runPdfJob(job: PdfJob, context: PdfContext): Promise<PdfResult> {
  try {
    return await run(job, context);
  } catch (error) {
    if (error instanceof Failure) return { ok: false, code: error.code, message: error.message };
    if (/allocation|out of memory|array length/i.test(String(error))) {
      return {
        ok: false,
        code: 'out-of-memory',
        message: 'Your browser ran out of memory. Try a smaller PDF.',
      };
    }
    throw error;
  }
}

async function run(job: PdfJob, context: PdfContext): Promise<PdfDone> {
  const codecs = new Codecs(context.modules);
  const { limits, onProgress } = context;
  switch (job.kind) {
    case 'info': {
      const { doc } = await openPdf(job.source, limits.pdf);
      return { ...done([], [], doc.getPageCount()), ...describe(doc) };
    }
    case 'thumbnails':
      return thumbnails(job, await openPdf(job.source, limits.pdf), context);
    case 'build': {
      const built = await buildPdfs(
        job.sources,
        job.outputs,
        job.layout,
        codecs,
        limits,
        onProgress,
      );
      const files = built.files.map(({ name, bytes }) => file(name, bytes, PDF));
      return done(files, built.warnings, 0, await zip(files));
    }
    case 'compress': {
      const opened = await openPdf(job.source, limits.pdf);
      const name = renamed(job.source.name, '-compressed', 'pdf');
      return job.mode === 'light'
        ? compressLight(job.source, opened, job.targetBytes, name, codecs, context)
        : compressStrong(opened, job.targetBytes, name, codecs, context);
    }
    case 'pad': {
      const bytes = await padPdf(await openPdf(job.source, limits.pdf), job);
      return done([file(renamed(job.source.name, '-padded', 'pdf'), bytes, PDF)], []);
    }
    case 'grayscale': {
      const opened = await openPdf(job.source, limits.pdf);
      const bytes = await redraw(opened, 150, 80, true, codecs, context);
      const name = renamed(job.source.name, '-gray', 'pdf');
      const warnings = redrawn(opened);
      // Said first, because it is the reason not to download the file.
      if (bytes.length > opened.bytes.length) {
        warnings.unshift(
          `This gray PDF is bigger than your original: ${size(bytes.length)}, up from ${size(opened.bytes.length)}.`,
        );
      }
      return done([file(name, bytes, PDF)], warnings);
    }
    case 'sign':
    case 'numbers':
    case 'watermark':
    case 'crop':
    case 'protect':
    case 'unlock': {
      const edited = await runEdit(job, limits.pdf);
      const name = renamed(job.source.name, edited.suffix, 'pdf');
      return done([file(name, edited.bytes, PDF)], edited.warnings);
    }
    case 'inspect':
      return inspectFile(job.source, limits.pdf, limits.image);
    case 'clean':
      return cleanFile(job.source, limits.pdf, limits.image, codecs);
    case 'text':
      return toText(job, await openPdf(job.source, limits.pdf), context);
    case 'images':
      return toImages(job, await openPdf(job.source, limits.pdf), codecs, context);
  }
}

async function compressLight(
  source: PdfSource,
  opened: Opened,
  targetBytes: number | null,
  name: string,
  codecs: Codecs,
  { limits, onProgress }: PdfContext,
): Promise<PdfDone> {
  const levels = targetBytes === null ? LIGHT_LEVELS.slice(0, 1) : LIGHT_LEVELS;
  const warnings = opened.password === undefined ? [] : ['The new PDF is not password protected.'];
  let best: Uint8Array<ArrayBuffer> | null = null;
  for (const [index, level] of levels.entries()) {
    // Each level starts from the original, so pictures aren't compressed twice.
    const { doc } = index === 0 ? opened : await openPdf(source, limits.pdf);
    await compressPictures(doc, codecs, level);
    stripExtras(doc);
    const bytes = new Uint8Array(await doc.save({ useObjectStreams: true }));
    if (best === null || bytes.length < best.length) best = bytes;
    onProgress((index + 1) / levels.length);
    if (targetBytes === null || best.length <= targetBytes) break;
  }
  if (best === null) throw new Error('Nothing was compressed');

  if (targetBytes !== null && best.length > targetBytes) {
    throw new Failure(
      'target-unreachable',
      `Light compression can’t get this under ${size(targetBytes)}. The smallest is ${size(best.length)}. Raise the limit, or try Strong.`,
    );
  }
  const original = opened.bytes;
  if (best.length >= original.length && opened.password === undefined) {
    if (targetBytes === null || original.length <= targetBytes) {
      return done(
        [file(name, original, PDF)],
        ['This PDF is already as small as Light can make it. This is your original, unchanged.'],
      );
    }
  }
  await checkPdf(best, opened.doc.getPageCount());
  return done([file(name, best, PDF)], warnings);
}

async function compressStrong(
  opened: Opened,
  targetBytes: number | null,
  name: string,
  codecs: Codecs,
  context: PdfContext,
): Promise<PdfDone> {
  const levels = targetBytes === null ? STRONG_LEVELS.slice(1, 2) : STRONG_LEVELS;
  let smallest = Infinity;
  for (const [dpi, quality] of levels) {
    const bytes = await redraw(opened, dpi, quality, false, codecs, context);
    smallest = Math.min(smallest, bytes.length);
    if (targetBytes !== null && bytes.length > targetBytes) continue;
    // Then the original is within any limit that the bigger file is within.
    if (bytes.length >= opened.bytes.length) {
      return done(
        [file(name, opened.bytes, PDF)],
        ['Strong can’t make this PDF any smaller. This is your original, unchanged.'],
      );
    }
    return done([file(name, bytes, PDF)], redrawn(opened));
  }
  throw new Failure(
    'target-unreachable',
    `Even Strong can’t get this under ${size(targetBytes ?? 0)}. The smallest is ${size(smallest)}. Raise the limit or split the PDF.`,
  );
}

/** A new PDF whose pages are pictures of the old ones. */
async function redraw(
  opened: Opened,
  dpi: number,
  quality: number,
  gray: boolean,
  codecs: Codecs,
  context: PdfContext,
): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  await eachPage(opened, context, async (renderer, index) => {
    const { width, height } = await renderer.size(index);
    const raster = rasterOf(await renderer.render(index, dpi / 72));
    if (gray) adjust(raster, { color: 'grayscale', brightness: 0, contrast: 0 });
    const jpg = gray
      ? await codecs.encodeGrayJpg(raster, quality)
      : await codecs.encode('jpg', raster, quality);
    doc.addPage([width, height]).drawImage(await doc.embedJpg(jpg), { x: 0, y: 0, width, height });
  });
  const bytes = new Uint8Array(await doc.save());
  await checkPdf(bytes, opened.doc.getPageCount());
  return bytes;
}

async function toImages(
  job: Extract<PdfJob, { kind: 'images' }>,
  opened: Opened,
  codecs: Codecs,
  context: PdfContext,
): Promise<PdfDone> {
  const files: OutputFile[] = [];
  const warnings = new Set<string>();
  const digits = String(opened.doc.getPageCount()).length;
  await eachPage(opened, context, async (renderer, index) => {
    const { width, height } = await renderer.size(index);
    // A poster-sized page is drawn smaller rather than not at all.
    const fit = Math.sqrt(context.limits.image.pixels / (width * height));
    const scale = Math.min(job.dpi / 72, fit);
    if (scale < job.dpi / 72) warnings.add('Very large pages were drawn at a lower resolution.');
    const raster = rasterOf(await renderer.render(index, scale));
    const bytes = await codecs.encode(job.format, raster, 90);
    const page = String(index + 1).padStart(digits, '0');
    const name = renamed(job.source.name, `-page-${page}`, job.format);
    files.push(
      file(name, new Uint8Array(bytes), job.format === 'jpg' ? 'image/jpeg' : 'image/png'),
    );
  });
  return done(files, [...warnings], files.length, await zip(files));
}

async function toText(
  job: Extract<PdfJob, { kind: 'text' }>,
  opened: Opened,
  { assets, onProgress }: PdfContext,
): Promise<PdfDone> {
  const renderer = await openRenderer(opened.bytes, opened.password, assets, { canvas: false });
  const pages: TextRun[][] = [];
  try {
    for (let page = 0; page < renderer.pages; page++) {
      pages.push(await renderer.text(page));
      onProgress((page + 1) / renderer.pages);
    }
  } finally {
    await renderer.close();
  }
  const { text, empty, characters } = layoutText(pages, job.format);
  if (characters === 0) {
    throw new Failure(
      'no-text',
      'This PDF has no text to read. It looks like a scan: its pages are pictures. Reading text from pictures (OCR) is planned but not built yet.',
    );
  }
  const warnings: string[] = [];
  if (SHAPED_SCRIPTS.test(text)) {
    warnings.push(
      'This PDF has Kannada, Hindi or another script whose letters join. Vowel signs may be missing, and words may be split. Check the text against the PDF.',
    );
  }
  if (empty.length > 0) {
    warnings.push(
      `${empty.length === 1 ? 'Page' : 'Pages'} ${pageList(empty)} ${empty.length === 1 ? 'has' : 'have'} no text. ${empty.length === 1 ? 'It is' : 'They are'} probably scans, so nothing was read from ${empty.length === 1 ? 'it' : 'them'}.`,
    );
  }
  if (job.format === 'md') {
    warnings.push(
      'Headings and lists are guessed from letter sizes and bullets. Tables and columns are not rebuilt. Check the result.',
    );
  }
  if (opened.password !== undefined) warnings.push('The text file is not password protected.');
  // Read it back as the file will be read, and check that something is there.
  const bytes = new TextEncoder().encode(text);
  if (new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim() === '') {
    throw new Failure('check-failed', 'The text file didn’t pass its check. Please report this.');
  }
  const extension = job.format === 'md' ? 'md' : 'txt';
  const type = job.format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
  return done(
    [file(renamed(job.source.name, '', extension), new Uint8Array(bytes), type)],
    warnings,
  );
}

function pageList(pages: readonly number[]): string {
  const shown = pages.slice(0, 8).join(', ');
  return pages.length > 8 ? `${shown} and ${String(pages.length - 8)} more` : shown;
}

async function thumbnails(
  job: Extract<PdfJob, { kind: 'thumbnails' }>,
  opened: Opened,
  context: PdfContext,
): Promise<PdfDone> {
  const side = Math.min(job.side ?? THUMBNAIL_SIDE, 1600);
  await eachPage(opened, context, async (renderer, index) => {
    if (job.only !== undefined && job.only !== index) return;
    const { width, height } = await renderer.size(index);
    const canvas = await renderer.render(index, side / Math.max(width, height));
    context.onThumbnail(index, await canvas.convertToBlob({ type: 'image/png' }));
  });
  return done([], [], opened.doc.getPageCount());
}

async function eachPage(
  opened: Opened,
  { assets, onProgress }: PdfContext,
  work: (renderer: Renderer, page: number) => Promise<void>,
): Promise<void> {
  const renderer = await openRenderer(opened.bytes, opened.password, assets);
  try {
    for (let page = 0; page < renderer.pages; page++) {
      await work(renderer, page);
      onProgress((page + 1) / renderer.pages);
    }
  } finally {
    await renderer.close();
  }
}

function rasterOf(canvas: OffscreenCanvas): Raster {
  const context = canvas.getContext('2d');
  if (context === null) throw new Failure('out-of-memory', 'Your browser ran out of memory.');
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

function redrawn({ password }: Opened): string[] {
  const warnings = [
    'Pages are now pictures: text can’t be selected or searched, and links are gone.',
  ];
  if (password !== undefined) warnings.push('The new PDF is not password protected.');
  return warnings;
}

function done(
  files: OutputFile[],
  warnings: string[],
  pages = 0,
  zipped: Blob | null = null,
): PdfDone {
  return { ok: true, files, zip: zipped, warnings, pages };
}

function file(name: string, bytes: Uint8Array<ArrayBuffer>, type: string): OutputFile {
  return { name, blob: new Blob([bytes], { type }) };
}

export async function zip(files: OutputFile[]): Promise<Blob | null> {
  if (files.length < 2) return null;
  const entries: Zippable = {};
  for (const { name, blob } of files) entries[name] = new Uint8Array(await blob.arrayBuffer());
  return new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], { type: 'application/zip' });
}

export function renamed(name: string, suffix: string, extension: string): string {
  const base = name.replace(/\.[^./\\]*$/, '').replaceAll(/[/\\]/g, '_') || 'document';
  return `${base}${suffix}.${extension}`;
}

function size(bytes: number): string {
  return bytes < 1_000_000
    ? `${String(Math.ceil(bytes / 1000))} KB`
    : `${(bytes / 1e6).toFixed(1)} MB`;
}

/** The two kinds of file this tool reads, told apart by their first bytes. */
async function head(source: PdfSource, limit: number): Promise<'pdf' | 'image'> {
  if (source.file.size > limit) {
    throw new Failure('too-large', `${source.name} is over ${String(limit / 1e6)} MB.`);
  }
  const start = new Uint8Array(await source.file.slice(0, 1024).arrayBuffer());
  if (isPdf(start)) return 'pdf';
  if (detectFormat(start) !== null) return 'image';
  throw new Failure('unsupported', `${source.name} isn’t a PDF or a picture Chameleon can read.`);
}

/** What a page needs to lay itself out before anything is drawn. A PDF too odd to describe still opens. */
function describe(doc: PDFDocument): Pick<PdfDone, 'sizes' | 'found'> {
  const attempt = <T>(read: () => T, otherwise: T): T => {
    try {
      return read();
    } catch {
      return otherwise;
    }
  };
  return {
    sizes: attempt(
      () =>
        doc.getPages().map((page) => {
          const { width, height } = frameOf(page);
          return { width, height };
        }),
      [],
    ),
    found: attempt(() => findPdfMetadata(doc), []),
  };
}

async function inspectFile(source: PdfSource, pdf: PdfLimits, image: Limits): Promise<PdfDone> {
  const kind = await head(source, Math.max(pdf.bytes, image.bytes));
  if (kind === 'pdf') {
    const opened = await openPdf(source, pdf);
    return { ...done([], [], opened.doc.getPageCount()), found: findPdfMetadata(opened.doc) };
  }
  const bytes = new Uint8Array(await source.file.arrayBuffer());
  return { ...done([], []), found: await findImageMetadata(bytes) };
}

async function cleanFile(
  source: PdfSource,
  pdf: PdfLimits,
  image: Limits,
  codecs: Codecs,
): Promise<PdfDone> {
  const kind = await head(source, Math.max(pdf.bytes, image.bytes));
  if (kind === 'pdf') {
    const opened = await openPdf(source, pdf);
    const bytes = await stripPdf(opened);
    const warnings =
      opened.password === undefined ? [] : ['The new PDF is not password protected.'];
    return done([file(renamed(source.name, '-clean', 'pdf'), bytes, PDF)], warnings);
  }
  const original = new Uint8Array(await source.file.arrayBuffer());
  try {
    const { bytes, kept } = cleanImage(original);
    // Read it back: what was found before must be gone, and the pixels must still decode.
    const left = await findImageMetadata(bytes);
    if (left.length > 0) {
      throw new Failure(
        'check-failed',
        'Some details were still there after cleaning, so the file was thrown away. Please report this.',
      );
    }
    const kind2 = detectFormat(bytes);
    if (kind2 === null)
      throw new Failure(
        'check-failed',
        'The cleaned picture could not be read again, so it was thrown away.',
      );
    await codecs.decode(kind2, bytes);
    const extension = /\.([a-z0-9]+)$/i.exec(source.name)?.[1] ?? 'jpg';
    const format = detectFormat(bytes);
    const type = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    return done([file(renamed(source.name, '-clean', extension), bytes, type)], kept);
  } catch (error) {
    if (error instanceof CannotClean) throw new Failure('unsupported', error.message);
    throw error;
  }
}
