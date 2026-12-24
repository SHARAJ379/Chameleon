import createAvifDecoder from '@jsquash/avif/codec/dec/avif_dec.js';
import createAvifEncoder from '@jsquash/avif/codec/enc/avif_enc.js';
import { defaultOptions as avifDefaults } from '@jsquash/avif/meta.js';
import createJpegDecoder from '@jsquash/jpeg/codec/dec/mozjpeg_dec.js';
import createJpegEncoder from '@jsquash/jpeg/codec/enc/mozjpeg_enc.js';
import { defaultOptions as jpegDefaults } from '@jsquash/jpeg/meta.js';
import * as oxipng from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import * as png from '@jsquash/png/codec/pkg/squoosh_png.js';
import * as resizer from '@jsquash/resize/lib/resize/pkg/squoosh_resize.js';
import createWebpDecoder from '@jsquash/webp/codec/dec/webp_dec.js';
import createWebpEncoder from '@jsquash/webp/codec/enc/webp_enc_simd.js';
import { defaultOptions as webpDefaults } from '@jsquash/webp/meta.js';
import createLibheif from 'libheif-js/libheif-wasm/libheif.js';
import { Failure, type InputFormat, type OutputFormat } from '../types.ts';
import { decodeBmp } from './bmp.ts';
import { decodeGif } from './gif.ts';
import { ascii, avifTurns, damaged, join, riffChunks, uint24, viewOf } from './inspect.ts';
import { createRaster, orient, type Raster, type Size } from './raster.ts';
import type { ModuleName, Modules } from './wasm.ts';

/*
 * The codecs are called directly rather than through the jSquash wrappers, which would fetch their
 * own WebAssembly and start threads. Here the caller hands over modules that are already loaded.
 */

interface EmscriptenOptions {
  noInitialRun: boolean;
  instantiateWasm: (
    imports: WebAssembly.Imports,
    done: (instance: WebAssembly.Instance) => void,
  ) => WebAssembly.Exports;
  print: (line: string) => void;
  printErr: (line: string) => void;
}

/* The packages' own types rely on a namespace they don't export, so these describe what is used. */
type Factory<Module> = (options: EmscriptenOptions) => Module | Promise<Module>;
interface Decoder {
  decode: (data: ArrayBuffer, option?: boolean | number) => Raster | null;
}
interface Encoder {
  encode: (data: BufferSource, width: number, height: number, options: object) => Uint8Array | null;
}
interface HeifImage {
  get_width: () => number;
  get_height: () => number;
  is_primary: () => boolean;
  display: (target: Raster, done: (result: Raster | null) => void) => void;
}
interface Libheif {
  HeifDecoder: new () => { decode: (data: Uint8Array) => HeifImage[] };
}

/** Both are off unless asked for. */
export interface EncodeOptions {
  /**
   * Keeps the file size growing smoothly with quality, for finding a target size. Otherwise JPG
   * stores color in more detail from quality 80, which makes the size jump.
   */
  evenSteps?: boolean;
  /** Takes about half the time for a slightly larger JPG or WebP. The others aren't affected. */
  quick?: boolean;
}

interface Decoded {
  raster: Raster;
  warnings: string[];
}

export class Codecs {
  readonly #modules: Modules;
  readonly #ready = new Map<ModuleName, unknown>();
  /** What a codec printed during the last call. Some problems only show up there. */
  #printed: string[] = [];

  constructor(modules: Modules) {
    this.#modules = modules;
  }

  async decode(format: InputFormat, bytes: Uint8Array<ArrayBuffer>): Promise<Decoded> {
    this.#printed = [];
    const warnings: string[] = [];
    try {
      const raster = await this.#decodePixels(format, bytes, warnings);
      if (raster === null) throw damaged();
      if (this.#printed.some((line) => line.includes('Premature end'))) {
        warnings.push('This file is incomplete. Part of the picture is missing.');
      }
      // Browsers hand back an ImageData, whose fields a spread would silently leave behind.
      const { data, width, height } = raster;
      return { raster: { data, width, height }, warnings };
    } catch (error) {
      if (error instanceof Failure) throw error;
      throw isOutOfMemory(error) ? outOfMemory() : damaged();
    }
  }

  async #decodePixels(
    format: InputFormat,
    bytes: Uint8Array<ArrayBuffer>,
    warnings: string[],
  ): Promise<Raster | null> {
    switch (format) {
      case 'jpg': {
        const decoder = await this.#emscripten<Decoder>('jpgDecode', createJpegDecoder);
        // `true` turns the pixels upright, following the orientation in the EXIF data.
        return decoder.decode(bytes.buffer, true);
      }
      case 'png':
        this.#rust('png', png.initSync);
        return png.decode(bytes);
      case 'webp': {
        const decoder = await this.#emscripten<Decoder>('webpDecode', createWebpDecoder);
        return decodeWebp(bytes, (still) => decoder.decode(still.buffer));
      }
      case 'avif': {
        const decoder = await this.#emscripten<Decoder>('avifDecode', createAvifDecoder);
        const turns = avifTurns(bytes);
        const raster = decoder.decode(bytes.buffer, 8);
        // The decoder leaves turning to whoever shows the picture.
        return raster === null ? null : orient(raster, turns);
      }
      case 'gif':
        return decodeGif(bytes);
      case 'bmp':
        return decodeBmp(bytes);
      case 'heic':
        return this.#decodeHeic(bytes, warnings);
    }
  }

  async #decodeHeic(bytes: Uint8Array, warnings: string[]): Promise<Raster> {
    const libheif = await this.#emscripten<Libheif>('heicDecode', createLibheif);
    const images = new libheif.HeifDecoder().decode(bytes);
    const image = images.find((candidate) => candidate.is_primary()) ?? images[0];
    if (image === undefined) throw damaged();
    if (images.length > 1) {
      warnings.push(
        `This file holds ${String(images.length)} pictures. Only the main one was used.`,
      );
    }
    const raster = createRaster(image.get_width(), image.get_height());
    return new Promise((resolve, reject) => {
      image.display(raster, (result) => {
        if (result === null) reject(damaged());
        else resolve(raster);
      });
    });
  }

  async encode(
    format: OutputFormat,
    raster: Raster,
    quality: number,
    options: EncodeOptions = {},
  ): Promise<Uint8Array> {
    let bytes: Uint8Array | null;
    try {
      bytes = await this.#encodePixels(format, raster, quality, options);
    } catch (error) {
      // Anything else is a bug, and must not be passed off as the user's device being too small.
      if (!isOutOfMemory(error)) throw error;
      bytes = null;
    }
    // The encoders return nothing, without saying why, when they can't allocate what they need.
    if (bytes === null) throw outOfMemory();
    return bytes;
  }

  async #encodePixels(
    format: OutputFormat,
    { data, width, height }: Raster,
    quality: number,
    { evenSteps = false, quick = false }: EncodeOptions,
  ): Promise<Uint8Array | null> {
    switch (format) {
      case 'jpg': {
        const encoder = await this.#emscripten<Encoder>('jpgEncode', createJpegEncoder);
        return encoder.encode(data, width, height, {
          ...jpegDefaults,
          quality,
          auto_subsample: !evenSteps,
          progressive: !quick,
        });
      }
      case 'webp': {
        const encoder = await this.#emscripten<Encoder>('webpEncode', createWebpEncoder);
        // Sharp YUV stops colors bleeding along hard edges, as in screenshots and logos.
        return encoder.encode(data, width, height, {
          ...webpDefaults,
          quality,
          method: quick ? 2 : webpDefaults.method,
          use_sharp_yuv: 1,
        });
      }
      case 'avif': {
        const encoder = await this.#emscripten<Encoder>('avifEncode', createAvifEncoder);
        const bytes = new Uint8Array(data.buffer);
        return encoder.encode(bytes, width, height, { ...avifDefaults, quality, speed: 8 });
      }
      case 'png': {
        this.#rust('png', png.initSync);
        const plain = png.encode(new Uint8Array(data.buffer), width, height, 8);
        this.#rust('oxipng', oxipng.initSync);
        return oxipng.optimise(plain, 1, false, false);
      }
    }
  }

  /** A JPG with one channel, for gray pictures inside PDFs. */
  async encodeGrayJpg({ data, width, height }: Raster, quality: number): Promise<Uint8Array> {
    const encoder = await this.#emscripten<Encoder>('jpgEncode', createJpegEncoder);
    const GRAYSCALE = 1;
    const options = { ...jpegDefaults, quality, color_space: GRAYSCALE };
    const bytes = encoder.encode(data, width, height, options);
    if (bytes === null) throw outOfMemory();
    return bytes;
  }

  resize(raster: Raster, { width, height }: Size): Raster {
    if (raster.width === width && raster.height === height) return raster;
    const LANCZOS3 = 3;
    try {
      this.#rust('resize', resizer.initSync);
      const pixels = resizer.resize(
        new Uint8Array(raster.data.buffer),
        raster.width,
        raster.height,
        width,
        height,
        LANCZOS3,
        true,
        true,
      );
      return { data: new Uint8ClampedArray(pixels), width, height };
    } catch {
      throw outOfMemory();
    }
  }

  #module(name: ModuleName): WebAssembly.Module {
    const module = this.#modules[name];
    if (module === undefined) throw new Error(`The ${name} module was not loaded`);
    return module;
  }

  #rust(name: ModuleName, init: (module: WebAssembly.Module) => unknown): void {
    if (this.#ready.has(name)) return;
    this.#ready.set(name, init(this.#module(name)));
  }

  async #emscripten<Module>(name: ModuleName, factory: unknown): Promise<Module> {
    const existing = this.#ready.get(name);
    if (existing !== undefined) return existing as Module;
    const module = this.#module(name);
    const created = await (factory as Factory<Module>)({
      noInitialRun: true,
      instantiateWasm: (imports, done) => {
        const instance = new WebAssembly.Instance(module, imports);
        done(instance);
        return instance.exports;
      },
      print: () => undefined,
      printErr: (line) => {
        this.#printed.push(line);
      },
    });
    this.#ready.set(name, created);
    return created;
  }
}

function outOfMemory(): Failure {
  return new Failure(
    'out-of-memory',
    'Your browser ran out of memory. Try a smaller picture, or convert fewer at once.',
  );
}

function isOutOfMemory(error: unknown): boolean {
  return /allocation failed|array length|out of memory|enlarge memory/i.test(String(error));
}

/** The decoder only reads still images, so for an animation the first frame is repacked as one. */
function decodeWebp(
  bytes: Uint8Array<ArrayBuffer>,
  decode: (still: Uint8Array<ArrayBuffer>) => Raster | null,
): Raster | null {
  let canvas: Size | null = null;
  for (const { type, content } of riffChunks(bytes, 12)) {
    const view = viewOf(content);
    if (type === 'VP8X') canvas = { width: uint24(view, 4) + 1, height: uint24(view, 7) + 1 };
    if (type !== 'ANMF' || canvas === null) continue;

    const frame = decode(stillWebp(content));
    if (frame === null) return null;
    const raster = createRaster(canvas.width, canvas.height);
    const left = uint24(view, 0) * 2;
    const top = uint24(view, 3) * 2;
    const visible = Math.min(frame.width, raster.width - left) * 4;
    for (let y = 0; y < Math.min(frame.height, raster.height - top); y++) {
      const from = y * frame.width * 4;
      raster.data.set(
        frame.data.subarray(from, from + visible),
        ((top + y) * raster.width + left) * 4,
      );
    }
    return raster;
  }
  return decode(bytes);
}

/** A frame starts with its position, size, duration and flags. Its chunks follow at byte 16. */
function stillWebp(frame: Uint8Array): Uint8Array<ArrayBuffer> {
  const chunks = frame.subarray(16);
  const header = new Uint8Array(30);
  const view = viewOf(header);
  header.set(new TextEncoder().encode('RIFF'), 0);
  view.setUint32(4, header.length - 8 + chunks.length, true);
  header.set(new TextEncoder().encode('WEBPVP8X'), 8);
  view.setUint32(16, 10, true);
  const HAS_ALPHA = 0x10;
  header[20] = ascii(chunks, 0, 4) === 'VP8 ' ? 0 : HAS_ALPHA;
  header.set(frame.subarray(6, 12), 24);
  return join([header, chunks]);
}
