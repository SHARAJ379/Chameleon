import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
import { Failure } from '../types.ts';

/*
 * pdf.js normally starts its own worker and fetches fonts and decoders as it goes. Here it already
 * runs in a worker, so its worker code is handed to it, and every file it needs is passed in.
 */
Object.assign(globalThis, { pdfjsWorker });

/** Fonts, character maps and image decoders, by file name. */
export type PdfAssets = ReadonlyMap<string, ArrayBuffer>;

class CanvasFactory {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true }) };
  }
  reset({ canvas }: { canvas: OffscreenCanvas }, width: number, height: number) {
    canvas.width = width;
    canvas.height = height;
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  }
  destroy({ canvas }: { canvas: OffscreenCanvas }) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Filters normally build SVG in the page, and a worker has no page. */
class FilterFactory {
  addFilter = () => 'none';
  addHCMFilter = () => 'none';
  addAlphaFilter = () => 'none';
  addLuminosityFilter = () => 'none';
  addHighlightHCMFilter = () => 'none';
  addKnockoutFilter = () => 'none';
  destroy = () => undefined;
}

export interface TextRun {
  text: string;
  /** From the left edge of the page, in points. */
  x: number;
  /** From the bottom edge of the page, in points. */
  y: number;
  /** How far it reaches to the right, in points. */
  width: number;
  /** Letter height, in points. */
  size: number;
}

export interface Renderer {
  pages: number;
  /** Page size in points, as it is shown. */
  size: (page: number) => Promise<{ width: number; height: number }>;
  render: (page: number, scale: number) => Promise<OffscreenCanvas>;
  /** The pieces of text on a page, with where each sits. Reading text needs no canvas. */
  text: (page: number) => Promise<TextRun[]>;
  close: () => Promise<void>;
}

export async function openRenderer(
  bytes: Uint8Array,
  password: string | undefined,
  assets: PdfAssets,
  { canvas = true }: { canvas?: boolean } = {},
): Promise<Renderer> {
  if (canvas && typeof OffscreenCanvas === 'undefined') {
    throw new Failure(
      'unsupported',
      'This browser is too old to draw PDF pages. Update Safari, or use another browser.',
    );
  }
  class BinaryDataFactory {
    fetch({ filename }: { filename: string }): Promise<Uint8Array> {
      const data = assets.get(filename);
      if (data === undefined) return Promise.reject(new Error(`Missing ${filename}`));
      return Promise.resolve(new Uint8Array(data.slice(0)));
    }
  }
  const task = pdfjs.getDocument({
    // pdf.js takes the buffer over, so it gets a copy.
    data: bytes.slice(),
    ...(password === undefined ? {} : { password }),
    CanvasFactory,
    FilterFactory,
    BinaryDataFactory,
    cMapUrl: 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: 'fonts/',
    wasmUrl: 'wasm/',
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    disableWorkerRendering: true,
    verbosity: 0,
  });
  const doc = await task.promise;

  return {
    pages: doc.numPages,
    size: async (page) => {
      const { width, height } = (await doc.getPage(page + 1)).getViewport({ scale: 1 });
      return { width, height };
    },
    render: async (index, scale) => {
      const page = await doc.getPage(index + 1);
      const viewport = page.getViewport({ scale });
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(viewport.width)),
        Math.max(1, Math.round(viewport.height)),
      );
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        viewport,
        background: '#fff',
      }).promise;
      page.cleanup();
      return canvas;
    },
    text: async (index) => {
      const page = await doc.getPage(index + 1);
      const { items } = await page.getTextContent();
      page.cleanup();
      const runs: TextRun[] = [];
      for (const item of items) {
        // A piece that is only spaces is kept: it can be all that parts two words.
        if (!('str' in item)) continue;
        // A letter that the font has no code for can come through as a control character.
        const text = item.str.replace(/[^\P{Cc}\s]/gu, '');
        if (text === '') continue;
        const [a, b, , , x, y] = item.transform as number[];
        runs.push({
          text,
          x: x ?? 0,
          y: y ?? 0,
          width: item.width,
          size: Math.hypot(a ?? 0, b ?? 0) || item.height,
        });
      }
      return runs;
    },
    close: () => task.destroy(),
  };
}
