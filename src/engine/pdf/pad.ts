import { PDFDict, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { Failure } from '../types.ts';
import { checkPdf } from './build.ts';
import { collectGarbage } from './compress.ts';
import type { Opened } from './open.ts';

const FILLER = PDFName.of('ChameleonFiller');
const NOTE = 'Empty filler, added so that this file reaches the smallest size a form accepts.\n';
const LINE = `${' '.repeat(79)}\n`;

/**
 * Makes a PDF larger without changing what it shows. The filler is an object of the document like
 * any other, because some checkers reject bytes after the end of a PDF.
 */
export async function padPdf(
  opened: Opened,
  { min, max }: { min: number; max: number },
): Promise<Uint8Array<ArrayBuffer>> {
  const { doc, password } = opened;
  if (password !== undefined) {
    throw new Failure(
      'locked',
      'This PDF is protected, and adding filler would remove the protection. It was left as it is.',
    );
  }
  if (isSigned(opened)) {
    throw new Failure(
      'unsupported',
      'This PDF has a digital signature, which any change would break. It was left as it is.',
    );
  }
  collectGarbage(doc);

  const ref = doc.context.nextRef();
  doc.catalog.set(FILLER, ref);
  // A little over the minimum, but never past the middle of a narrow range.
  const target = Math.ceil(Math.min(min * 1.02, (min + max) / 2));
  let length = 0;
  // Saving can shrink the rest of the file, so the filler is measured against what comes out. The
  // numbers that say where things are grow with it, which the next round makes up for.
  for (let round = 0; round < 6; round++) {
    doc.context.assign(ref, PDFRawStream.of(doc.context.obj({}), filler(length)));
    const bytes = new Uint8Array(await doc.save({ updateFieldAppearances: false }));
    if (length > 0 && bytes.length >= min && bytes.length <= max) {
      await checkPdf(bytes, doc.getPageCount());
      return bytes;
    }
    length = Math.max(1, length + target - bytes.length);
  }
  throw new Failure('target-unreachable', 'This PDF can’t be brought to the size the form takes.');
}

function filler(length: number): Uint8Array {
  const text = NOTE + LINE.repeat(Math.ceil(length / LINE.length));
  return new TextEncoder().encode(text.slice(0, length));
}

/** A signature says which bytes of the file it covers, and only a signature does. */
function isSigned({ doc }: Opened): boolean {
  const covers = (object: unknown) =>
    object instanceof PDFDict && object.has(PDFName.of('ByteRange'));
  return doc.context
    .enumerateIndirectObjects()
    .some(
      ([, object]) =>
        covers(object) || (object instanceof PDFDict && covers(object.lookup(PDFName.of('V')))),
    );
}
