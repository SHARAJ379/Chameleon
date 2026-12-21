import { degrees, PDFDocument, PDFName, type PDFPage } from '@cantoo/pdf-lib';
import type { Codecs } from '../image/codecs.ts';
import { inspect } from '../image/inspect.ts';
import { flattenOnWhite, hasTransparency } from '../image/raster.ts';
import type { Limits } from '../registry.ts';
import { Failure } from '../types.ts';
import { stripExtras } from './compress.ts';
import { openPdf, type Opened } from './open.ts';
import type { ImageLayout, PageRef, PdfLimits, PdfSource } from './types.ts';

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

interface Picture {
  bytes: Uint8Array;
  isPng: boolean;
  width: number;
  height: number;
}

export interface Built {
  files: { name: string; bytes: Uint8Array<ArrayBuffer> }[];
  warnings: string[];
}

/** Merging, splitting, reordering, rotating and deleting are all "these pages, in this order". */
export async function buildPdfs(
  sources: PdfSource[],
  outputs: { name: string; pages: PageRef[] }[],
  layout: ImageLayout,
  codecs: Codecs,
  limits: { pdf: PdfLimits; image: Limits },
  onProgress: (fraction: number) => void,
): Promise<Built> {
  const warnings = new Set<string>();
  const loaded: (Opened | Picture)[] = [];
  for (const source of sources) {
    const head = new Uint8Array(await source.file.slice(0, 1024).arrayBuffer());
    if (isPdf(head)) {
      const opened = await openPdf(source, limits.pdf);
      noteLosses(opened, source.name, warnings);
      loaded.push(opened);
    } else {
      loaded.push(await readPicture(source, codecs, limits.image, warnings));
    }
  }

  const files: Built['files'] = [];
  for (const [index, output] of outputs.entries()) {
    if (output.pages.length === 0) throw new Failure('unsupported', 'There are no pages to save.');
    if (output.pages.length > limits.pdf.pages) {
      throw new Failure(
        'too-large',
        `That makes ${String(output.pages.length)} pages. This device can handle ${String(limits.pdf.pages)}.`,
      );
    }
    const doc = await PDFDocument.create();
    // All pages from one source are copied together, so shared fonts and pictures stay shared.
    const copies = new Map<number, PDFPage[]>();
    for (const [at, source] of loaded.entries()) {
      if (!('doc' in source)) continue;
      const wanted = output.pages.filter((ref) => ref.source === at).map((ref) => ref.page);
      if (wanted.length > 0) copies.set(at, await doc.copyPages(source.doc, wanted));
    }
    for (const ref of output.pages) {
      const source = loaded[ref.source];
      if (source === undefined) throw new Error('Unknown source');
      let page: PDFPage;
      if ('doc' in source) {
        const copy = copies.get(ref.source)?.shift();
        if (copy === undefined) throw new Error('Missing page');
        page = doc.addPage(copy);
      } else {
        page = await addPicture(doc, source, layout);
      }
      page.setRotation(degrees((page.getRotation().angle + ref.rotate) % 360));
    }
    const bytes = new Uint8Array(await doc.save());
    await checkPdf(bytes, output.pages.length);
    files.push({ name: output.name, bytes });
    onProgress((index + 1) / outputs.length);
  }
  return { files, warnings: [...warnings] };
}

export function isPdf(head: Uint8Array): boolean {
  // The specification allows a little junk before the signature.
  return String.fromCharCode(...head.subarray(0, 1024)).includes('%PDF-');
}

/** Opens a finished file again. One that fails this is never offered for download. */
export async function checkPdf(bytes: Uint8Array, pages: number, password?: string): Promise<void> {
  const doc = await PDFDocument.load(bytes, {
    updateMetadata: false,
    ...(password === undefined ? {} : { password }),
  }).catch(() => null);
  if (doc?.getPageCount() !== pages) {
    throw new Failure(
      'check-failed',
      'The new PDF didn’t pass its check, so it was thrown away. Please report this.',
    );
  }
}

function noteLosses({ doc, password }: Opened, name: string, warnings: Set<string>): void {
  if (password !== undefined) warnings.add('The new PDF is not password protected.');
  if (doc.catalog.has(PDFName.of('Outlines'))) warnings.add(`Bookmarks in ${name} were not kept.`);
  if (doc.catalog.has(PDFName.of('AcroForm'))) {
    warnings.add(`Forms and signatures in ${name} may no longer work.`);
  }
}

async function readPicture(
  source: PdfSource,
  codecs: Codecs,
  limits: Limits,
  warnings: Set<string>,
): Promise<Picture> {
  if (source.file.size > limits.bytes) {
    throw new Failure('too-large', `${source.name} is over ${String(limits.bytes / 1e6)} MB.`);
  }
  const bytes = new Uint8Array(await source.file.arrayBuffer());
  const info = inspect(bytes);
  if (info.width * info.height > limits.pixels) {
    throw new Failure('too-large', `${source.name} has too many pixels for this device.`);
  }
  const { raster } = await codecs.decode(info.format, bytes);
  if (info.hasMoreFrames) warnings.add(`${source.name} is animated. Only its first frame is used.`);
  // PNG keeps transparency and hard edges. Photos are far smaller as JPG.
  const isPng = info.format === 'png' || info.format === 'gif' || hasTransparency(raster);
  if (!isPng) flattenOnWhite(raster);
  const encoded = await codecs.encode(isPng ? 'png' : 'jpg', raster, 92);
  return { bytes: encoded, isPng, width: raster.width, height: raster.height };
}

async function addPicture(
  doc: PDFDocument,
  picture: Picture,
  { size, margin }: ImageLayout,
): Promise<PDFPage> {
  const image = picture.isPng
    ? await doc.embedPng(picture.bytes)
    : await doc.embedJpg(picture.bytes);
  // 96 pixels to the inch, as screens count them.
  let width = picture.width * 0.75;
  let height = picture.height * 0.75;
  let pageWidth = width + margin * 2;
  let pageHeight = height + margin * 2;
  if (size !== 'fit') {
    const [short, long] = PAGE_SIZES[size];
    [pageWidth, pageHeight] = width > height ? [long, short] : [short, long];
    const scale = Math.min((pageWidth - margin * 2) / width, (pageHeight - margin * 2) / height);
    width *= scale;
    height *= scale;
  }
  const page = doc.addPage([pageWidth, pageHeight]);
  page.drawImage(image, {
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  });
  return page;
}

/** "1-3, 5, 8-" becomes [[0,1,2], [4], [7, ...]]. */
export function parseRanges(text: string, pages: number): number[][] {
  const parts = text.split(',').map((part) => part.trim());
  return parts.map((part) => {
    const match = /^(\d+)(\s*-\s*(\d*))?$/.exec(part);
    const first = Number(match?.[1]);
    const last = match?.[2] === undefined ? first : Number(match[3] === '' ? pages : match[3]);
    if (!match || first < 1 || last > pages || first > last) {
      throw new Failure(
        'unsupported',
        `“${part}” isn’t a page range. Use numbers from 1 to ${String(pages)}, such as 1-3, 5.`,
      );
    }
    return Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i);
  });
}

/** The PDF again with no document information and no XMP. Pages, text and links are untouched. */
export async function stripPdf(opened: Opened): Promise<Uint8Array<ArrayBuffer>> {
  stripExtras(opened.doc);
  const bytes = new Uint8Array(await opened.doc.save());
  await checkPdf(bytes, opened.doc.getPageCount());
  return bytes;
}
