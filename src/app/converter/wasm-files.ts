import avifDecode from '@jsquash/avif/codec/dec/avif_dec.wasm?url';
import avifEncode from '@jsquash/avif/codec/enc/avif_enc.wasm?url';
import jpgDecode from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm?url';
import jpgEncode from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url';
import oxipng from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm?url';
import png from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm?url';
import resize from '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm?url';
import webpDecode from '@jsquash/webp/codec/dec/webp_dec.wasm?url';
import webpEncode from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url';
import heicDecode from 'libheif-js/libheif-wasm/libheif.wasm?url';
import { compile } from '../download.ts';
import type { ModuleName, Modules } from '@/engine/image/wasm.ts';

const URLS: Readonly<Record<ModuleName, string>> = {
  jpgDecode,
  jpgEncode,
  png,
  oxipng,
  webpDecode,
  webpEncode,
  avifDecode,
  avifEncode,
  heicDecode,
  resize,
};

const compiled = new Map<ModuleName, Promise<WebAssembly.Module>>();

/** Fetches and compiles codecs once. A failed load is forgotten, so it can be tried again. */
export async function loadModules(names: readonly ModuleName[]): Promise<Modules> {
  const entries = await Promise.all(
    names.map(async (name) => {
      let module = compiled.get(name);
      if (module === undefined) {
        module = compile(URLS[name]);
        compiled.set(name, module);
        module.catch(() => compiled.delete(name));
      }
      return [name, await module] as const;
    }),
  );
  return Object.fromEntries(entries);
}
