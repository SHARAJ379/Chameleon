import {
  PDFDict,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFStream,
  PDFString,
  type PDFDocument,
} from '@cantoo/pdf-lib';
import { inflateSync, unzlibSync } from 'fflate';
import { describeXmp, type Found, type Group } from '../metadata.ts';

const FIELDS: readonly [string, Group, string][] = [
  ['Title', 'Other', 'Title'],
  ['Author', 'Author', 'Author'],
  ['Subject', 'Other', 'Subject'],
  ['Keywords', 'Other', 'Keywords'],
  ['Creator', 'Software', 'Creator (the program that made it)'],
  ['Producer', 'Software', 'Producer (the program that saved it)'],
  ['CreationDate', 'Dates', 'Created'],
  ['ModDate', 'Dates', 'Changed'],
];

function readText(value: unknown): string | null {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    return value.decodeText().replaceAll('\0', '').trim() || null;
  }
  return null;
}

/** A PDF date such as D:20201231235959Z, in words. */
function readDate(raw: string): string {
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(raw);
  if (!m) return raw;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00'] = m;
  return `${String(y)}-${mo}-${d} ${h}:${mi}:${s}`;
}

function xmpText(doc: PDFDocument): string | null {
  const stream = doc.context.lookup(doc.catalog.get(PDFName.of('Metadata')));
  if (!(stream instanceof PDFStream) || !(stream instanceof PDFRawStream)) return null;
  const raw = stream.getContents();
  const filter = stream.dict.get(PDFName.of('Filter'));
  try {
    const bytes = filter === PDFName.of('FlateDecode') ? unzlibSync(raw) : raw;
    return new TextDecoder().decode(bytes);
  } catch {
    try {
      return new TextDecoder().decode(inflateSync(raw));
    } catch {
      return null;
    }
  }
}

/** Every piece of document information a PDF carries, in words. Empty means there is none. */
export function findPdfMetadata(doc: PDFDocument): Found[] {
  const found: Found[] = [];
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info instanceof PDFDict) {
    for (const [key, group, label] of FIELDS) {
      const raw = readText(info.lookup(PDFName.of(key)));
      if (raw === null) continue;
      found.push({ group, label, value: group === 'Dates' ? readDate(raw) : raw });
    }
    const known = new Set(FIELDS.map(([key]) => key));
    for (const key of info.keys()) {
      const name = key.decodeText();
      const raw = readText(info.lookup(key));
      if (!known.has(name) && raw !== null) found.push({ group: 'Other', label: name, value: raw });
    }
  }
  const xmp = xmpText(doc);
  if (xmp !== null) found.push(...describeXmp(xmp));
  return found;
}
