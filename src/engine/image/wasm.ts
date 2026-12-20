import type { InputFormat, OutputFormat } from '../types.ts';

export type ModuleName =
  | 'jpgDecode'
  | 'jpgEncode'
  | 'png'
  | 'oxipng'
  | 'webpDecode'
  | 'webpEncode'
  | 'avifDecode'
  | 'avifEncode'
  | 'heicDecode'
  | 'resize';

export type Modules = Partial<Record<ModuleName, WebAssembly.Module>>;

const DECODERS: Readonly<Record<InputFormat, readonly ModuleName[]>> = {
  jpg: ['jpgDecode'],
  png: ['png'],
  webp: ['webpDecode'],
  avif: ['avifDecode'],
  gif: [],
  bmp: [],
  // The JPG encoder makes the preview, because most browsers can't show HEIC.
  heic: ['heicDecode', 'jpgEncode'],
};

const ENCODERS: Readonly<Record<OutputFormat, readonly ModuleName[]>> = {
  jpg: ['jpgEncode'],
  png: ['png', 'oxipng'],
  webp: ['webpEncode'],
  avif: ['avifEncode'],
};

/** Everything one conversion needs, so it can all be loaded before the conversion starts. */
export function modulesFor(input: InputFormat, output: OutputFormat): ModuleName[] {
  return [
    ...new Set<ModuleName>([
      'resize',
      ...DECODERS[input],
      ...ENCODERS[output],
      // The result is opened again to check it.
      ...DECODERS[output],
    ]),
  ];
}
