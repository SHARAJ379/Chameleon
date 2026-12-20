import { EncryptedPDFError, PDFDocument } from '@cantoo/pdf-lib';
import { Failure } from '../types.ts';
import type { PdfLimits, PdfSource } from './types.ts';

export interface Opened {
  doc: PDFDocument;
  bytes: Uint8Array<ArrayBuffer>;
  /** The password that worked, which is empty for files that only restrict editing. */
  password: string | undefined;
}

export async function openPdf(source: PdfSource, limits: PdfLimits): Promise<Opened> {
  if (source.file.size > limits.bytes) {
    throw new Failure(
      'too-large',
      `${source.name} is over ${String(limits.bytes / 1e6)} MB, the most Chameleon can open.`,
    );
  }
  const bytes = new Uint8Array(await source.file.arrayBuffer());
  const opened = await load(bytes, source);
  let pages: number;
  try {
    pages = opened.doc.getPageCount();
  } catch {
    throw damaged(source.name);
  }
  if (pages === 0) throw damaged(source.name);
  if (pages > limits.pages) {
    throw new Failure(
      'too-large',
      `${source.name} has ${String(pages)} pages. This device can handle ${String(limits.pages)}.`,
    );
  }
  return opened;
}

async function load(
  bytes: Uint8Array<ArrayBuffer>,
  { name, password }: PdfSource,
): Promise<Opened> {
  const attempt = async (secret: string | undefined): Promise<Opened> => {
    const options = { updateMetadata: false, throwOnInvalidObject: false };
    const doc = await PDFDocument.load(
      bytes,
      secret === undefined ? options : { ...options, password: secret },
    );
    return { doc, bytes, password: secret };
  };
  const locked = new Failure(
    'locked',
    password === undefined
      ? `${name} is locked with a password. Enter it to open the file.`
      : `That password doesn’t open ${name}.`,
  );
  try {
    return await attempt(password);
  } catch (error) {
    if (error instanceof EncryptedPDFError) {
      // Many files only restrict editing, and open with an empty password.
      return attempt('').catch(() => {
        throw locked;
      });
    }
    if (/password/i.test(String(error))) throw locked;
    throw damaged(name);
  }
}

function damaged(name: string): Failure {
  return new Failure('corrupt', `${name} is damaged or incomplete, so it can’t be opened.`);
}
