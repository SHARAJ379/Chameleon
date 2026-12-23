import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync, type Zippable } from 'fflate';
import type { Plugin } from 'vite';

const ID = 'virtual:pdf-assets';
const DEV_PATH = '/@pdf-assets.zip';
const FOLDERS = ['cmaps', 'standard_fonts', 'wasm'];
const WANTED = /\.(bcmap|pfb|ttf)$|^(openjpeg|jbig2|qcms_bg)\.wasm$/;

/**
 * Packs the fonts, character maps and image decoders of pdf.js into one file. There are about 200,
 * and saving that many one by one for offline use stalls WebKit.
 */
export function pdfAssets(root: string): Plugin {
  const pack = () => {
    const files: Zippable = {};
    for (const folder of FOLDERS) {
      const directory = join(root, folder);
      for (const name of readdirSync(directory)
        .filter((each) => WANTED.test(each))
        .sort()) {
        // A fixed date and order keep the file, and so its name, the same on every computer.
        files[name] = [readFileSync(join(directory, name)), { mtime: '2000-01-01T00:00:00' }];
      }
    }
    return zipSync(files);
  };
  let isBuild = false;

  return {
    name: 'chameleon:pdf-assets',
    configResolved: ({ command }) => {
      isBuild = command === 'build';
    },
    configureServer: (server) => {
      server.middlewares.use(DEV_PATH, (_, response) => {
        response.setHeader('Content-Type', 'application/zip');
        response.end(pack());
      });
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load(id) {
      if (id !== `\0${ID}`) return null;
      if (!isBuild) return `export default ${JSON.stringify(DEV_PATH)};`;
      const file = this.emitFile({ type: 'asset', name: 'pdf-assets.zip', source: pack() });
      return `export default import.meta.ROLLUP_FILE_URL_${file};`;
    },
  };
}
