import {
  degrees,
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from '@cantoo/pdf-lib';
import { Failure } from '../types.ts';
import { checkPdf, parseRanges } from './build.ts';
import { collectGarbage, stripExtras } from './compress.ts';
import { openPdf } from './open.ts';
import type { Box, EditJob, PdfLimits } from './types.ts';

/** Said in the screen and checked in the tests. */
export const ENCRYPTION = 'AES-256 (PDF 2.0, security handler revision 6)';

const MARGIN = 28;
const TILE_GAP = 1.6;

export interface Edited {
  bytes: Uint8Array<ArrayBuffer>;
  suffix: string;
  warnings: string[];
}

export async function runEdit(job: EditJob, limits: PdfLimits): Promise<Edited> {
  const opened = await openPdf(job.source, limits);
  const { doc } = opened;
  const warnings: string[] = [];
  const wasLocked = opened.password !== undefined && opened.password !== '';
  if (job.kind !== 'protect' && wasLocked) {
    warnings.push('The new PDF is not password protected.');
  }
  let suffix: string;
  switch (job.kind) {
    case 'sign':
      await sign(doc, job);
      suffix = '-signed';
      warnings.push(
        'The signature is a picture on the page. It is not a certified digital signature.',
      );
      break;
    case 'numbers':
      await numbers(doc, job, warnings);
      suffix = '-numbered';
      break;
    case 'watermark':
      await watermark(doc, job, warnings);
      suffix = '-watermarked';
      break;
    case 'crop':
      crop(doc, job);
      suffix = '-cropped';
      break;
    case 'unlock':
      if (job.source.password === undefined || job.source.password === '') {
        throw new Failure('unsupported', 'Type the password first. Chameleon never guesses one.');
      }
      if (await opensWithoutPassword(opened.bytes)) {
        throw new Failure(
          'unsupported',
          'This PDF doesn’t ask for a password to open, so there is nothing to unlock.',
        );
      }
      suffix = '-unlocked';
      break;
    case 'protect':
      if (job.password === '') throw new Failure('unsupported', 'Choose a password first.');
      suffix = '-protected';
      warnings.push(
        `Locked with ${ENCRYPTION}. If you forget the password, nobody can open the file, not even Chameleon.`,
        'Printing and copying limits are requests. Some programs ignore them. The password is what protects the file.',
        'Any digital signature this PDF had is no longer valid.',
      );
      break;
  }
  // A file that was opened with a password also carries its old lock and index objects.
  if (job.keepMetadata === true) collectGarbage(doc);
  else stripExtras(doc);
  if (job.kind === 'protect') encrypt(doc, job);
  const bytes = new Uint8Array(await doc.save());
  await checkPdf(bytes, doc.getPageCount(), job.kind === 'protect' ? job.password : undefined);
  return { bytes, suffix, warnings };
}

function pageAt(doc: PDFDocument, index: number): PDFPage {
  if (index < 0 || index >= doc.getPageCount()) {
    throw new Failure('unsupported', `There is no page ${String(index + 1)}.`);
  }
  return doc.getPage(index);
}

interface Frame {
  /** The page as shown, in points. */
  width: number;
  height: number;
  /** Turns a point of the shown page (from its bottom left) into the page's own space. */
  map: (sx: number, sy: number) => { x: number; y: number };
  /** The rotation that makes something drawn in the page's space look upright when shown. */
  upright: number;
}

function frameOf(page: PDFPage): Frame {
  const { x, y, width, height } = page.getCropBox();
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = turn % 180 !== 0;
  const shownW = sideways ? height : width;
  const shownH = sideways ? width : height;
  const map = (sx: number, sy: number) => {
    switch (turn) {
      case 90:
        return { x: x + shownH - sy, y: y + sx };
      case 180:
        return { x: x + shownW - sx, y: y + shownH - sy };
      case 270:
        return { x: x + sy, y: y + shownW - sx };
      default:
        return { x: x + sx, y: y + sy };
    }
  };
  return { width: shownW, height: shownH, map, upright: (360 - turn) % 360 };
}

async function sign(doc: PDFDocument, job: Extract<EditJob, { kind: 'sign' }>): Promise<void> {
  if (job.placements.length === 0) {
    throw new Failure('unsupported', 'Place the signature on a page first.');
  }
  const image = await doc.embedPng(job.png).catch(() => {
    throw new Failure('corrupt', 'That signature picture could not be read.');
  });
  for (const { page: index, box } of job.placements) {
    const page = pageAt(doc, index);
    const frame = frameOf(page);
    const width = box.width * frame.width;
    const height = box.height * frame.height;
    const origin = frame.map(box.x * frame.width, frame.height - box.y * frame.height - height);
    page.drawImage(image, {
      x: origin.x,
      y: origin.y,
      width,
      height,
      rotate: degrees(frame.upright),
    });
  }
}

function selected(range: string, pages: number): Set<number> {
  if (range.trim() === '') return new Set(Array.from({ length: pages }, (_, i) => i));
  return new Set(parseRanges(range, pages).flat());
}

function label(format: Extract<EditJob, { kind: 'numbers' }>['format'], n: number, total: number) {
  switch (format) {
    case 'n':
      return String(n);
    case 'n-of-total':
      return `${String(n)} / ${String(total)}`;
    case 'page-n':
      return `Page ${String(n)}`;
    case 'page-n-of-total':
      return `Page ${String(n)} of ${String(total)}`;
  }
}

/** Standard PDF fonts only draw Latin text. Say so, rather than fail on the first odd letter. */
async function latinFont(doc: PDFDocument, text: string): Promise<PDFFont> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // The font swaps letters it doesn't have for "?", so check before drawing.
  const known = new Set(font.getCharacterSet());
  if (Array.from(text).some((letter) => !known.has(letter.codePointAt(0) ?? 0))) {
    throw new Failure(
      'unsupported',
      'This text has letters the built-in font can’t draw. Use Latin letters and digits, or an image watermark.',
    );
  }
  return font;
}

async function numbers(
  doc: PDFDocument,
  job: Extract<EditJob, { kind: 'numbers' }>,
  warnings: string[],
): Promise<void> {
  const total = doc.getPageCount();
  const which = selected(job.range, total);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let n = job.start;
  for (let index = 0; index < total; index++) {
    if (!which.has(index)) continue;
    const page = doc.getPage(index);
    const text = label(job.format, n, total + job.start - 1);
    n++;
    const width = font.widthOfTextAtSize(text, job.size);
    const frame = frameOf(page);
    const sx = job.position.endsWith('left')
      ? MARGIN
      : job.position.endsWith('right')
        ? frame.width - MARGIN - width
        : (frame.width - width) / 2;
    const sy = job.position.startsWith('top') ? frame.height - MARGIN - job.size * 0.75 : MARGIN;
    const at = frame.map(sx, sy);
    page.drawText(text, {
      x: at.x,
      y: at.y,
      size: job.size,
      font,
      color: rgb(0, 0, 0),
      rotate: degrees(frame.upright),
    });
  }
  if (which.size < total) warnings.push('Pages outside the range were left as they were.');
}

async function watermark(
  doc: PDFDocument,
  job: Extract<EditJob, { kind: 'watermark' }>,
  warnings: string[],
): Promise<void> {
  const which = selected(job.range, doc.getPageCount());
  const opacity = Math.min(1, Math.max(0.02, job.opacity));
  const text = 'text' in job.content ? job.content.text.trim() : null;
  if (text === '') throw new Failure('unsupported', 'Type the watermark text first.');
  const font = text === null ? null : await latinFont(doc, text);
  const image =
    'png' in job.content
      ? await doc.embedPng(job.content.png).catch(() => {
          throw new Failure('corrupt', 'That watermark picture could not be read as a PNG.');
        })
      : null;

  for (const index of which) {
    const page = doc.getPage(index);
    const frame = frameOf(page);
    const w =
      text !== null && font
        ? font.widthOfTextAtSize(text, job.size)
        : ((image?.width ?? 1) / (image?.height ?? 1)) * job.size;
    const h = job.size;
    const centers: [number, number][] = [];
    if (job.layout === 'single') {
      centers.push([frame.width / 2, frame.height / 2]);
    } else {
      const stepX = w * TILE_GAP;
      const stepY = h * 3.2;
      for (let row = 0; row * stepY < frame.height + stepY; row++) {
        const shift = row % 2 === 0 ? 0 : stepX / 2;
        for (let cx = shift; cx < frame.width + stepX; cx += stepX) centers.push([cx, row * stepY]);
      }
    }
    const radians = (job.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const total = (job.rotation + frame.upright) % 360;
    for (const [cx, cy] of centers) {
      // Rotation is about the corner, so the corner is moved to keep the mark centered.
      const at = frame.map(cx - (w / 2) * cos + (h / 2) * sin, cy - (w / 2) * sin - (h / 2) * cos);
      if (text !== null && font) {
        page.drawText(text, {
          x: at.x,
          y: at.y,
          size: job.size,
          font,
          color: rgb(0.5, 0.5, 0.5),
          opacity,
          rotate: degrees(total),
        });
      } else if (image) {
        page.drawImage(image, {
          x: at.x,
          y: at.y,
          width: w,
          height: h,
          opacity,
          rotate: degrees(total),
        });
      }
    }
  }
  if (which.size < doc.getPageCount())
    warnings.push('Pages outside the range were left as they were.');
}

function crop(doc: PDFDocument, job: Extract<EditJob, { kind: 'crop' }>): void {
  if (job.boxes.length === 0) throw new Failure('unsupported', 'Choose what to keep first.');
  const apply = (index: number, box: Box) => {
    if (box.width <= 0.02 || box.height <= 0.02) {
      throw new Failure('unsupported', 'The area to keep is too small.');
    }
    const page = pageAt(doc, index);
    const frame = frameOf(page);
    const left = box.x * frame.width;
    const bottom = frame.height - (box.y + box.height) * frame.height;
    const a = frame.map(left, bottom);
    const b = frame.map(left + box.width * frame.width, bottom + box.height * frame.height);
    page.setCropBox(
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.abs(a.x - b.x),
      Math.abs(a.y - b.y),
    );
  };
  // A box for one page wins over the box for all pages. Each page is cut once, from its original.
  const all = job.boxes.find((b) => b.page === null);
  for (let index = 0; index < doc.getPageCount(); index++) {
    const own = job.boxes.find((b) => b.page === index);
    const chosen = own ?? all;
    if (chosen) apply(index, chosen.box);
  }
  for (const { page } of job.boxes) if (page !== null) pageAt(doc, page);
}

function encrypt(doc: PDFDocument, job: Extract<EditJob, { kind: 'protect' }>): void {
  const owner =
    job.ownerPassword === ''
      ? Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join('')
      : job.ownerPassword;
  doc.encrypt({
    userPassword: job.password,
    ownerPassword: owner,
    algorithm: 'AES-256',
    permissions: {
      printing: job.allowPrinting ? 'highResolution' : false,
      copying: job.allowCopying,
    },
  });
}

/** A file that opens with no password has nothing to unlock. */
async function opensWithoutPassword(bytes: Uint8Array): Promise<boolean> {
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
    return true;
  } catch {
    return false;
  }
}
