import { readFileSync } from 'node:fs';
import type { ModuleName, Modules } from './wasm.ts';

const FILES: Readonly<Record<ModuleName, string>> = {
  jpgDecode: '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm',
  jpgEncode: '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm',
  png: '@jsquash/png/codec/pkg/squoosh_png_bg.wasm',
  oxipng: '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm',
  webpDecode: '@jsquash/webp/codec/dec/webp_dec.wasm',
  webpEncode: '@jsquash/webp/codec/enc/webp_enc_simd.wasm',
  avifDecode: '@jsquash/avif/codec/dec/avif_dec.wasm',
  avifEncode: '@jsquash/avif/codec/enc/avif_enc.wasm',
  heicDecode: 'libheif-js/libheif-wasm/libheif.wasm',
  resize: '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm',
};

/**
 * Like the browser's ImageData, the fields are getters, so that a spread copies none of them. The
 * codecs would otherwise fill in a plainer object in Node and hide that kind of mistake.
 */
class BrowserLikeImageData {
  readonly #data: Uint8ClampedArray;
  readonly #width: number;
  readonly #height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    this.#data = data;
    this.#width = width;
    this.#height = height;
  }

  get data() {
    return this.#data;
  }
  get width() {
    return this.#width;
  }
  get height() {
    return this.#height;
  }
}

Object.assign(globalThis, { ImageData: BrowserLikeImageData });

/** Reads the codecs from disk. In the app, src/workers/wasm-files.ts fetches the same ones. */
export function loadAllModules(): Modules {
  return Object.fromEntries(
    Object.entries(FILES).map(([name, file]) => [
      name,
      new WebAssembly.Module(readFileSync(`node_modules/${file}`)),
    ]),
  );
}

/** Whether a JPG is stored in several passes, which takes longer to make and is a little smaller. */
export function isProgressive(jpg: Uint8Array): boolean {
  const [BASELINE, PROGRESSIVE] = [0xc0, 0xc2];
  for (let at = 2; at < jpg.length; at += 2 + (((jpg[at + 2] ?? 0) << 8) | (jpg[at + 3] ?? 0))) {
    const marker = jpg[at + 1];
    if (marker === BASELINE || marker === PROGRESSIVE) return marker === PROGRESSIVE;
  }
  throw new Error('Not a JPG');
}
