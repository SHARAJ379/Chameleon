# How to replace the HEIC decoder

Chameleon opens HEIC photos with [libheif-js](https://github.com/catdad-experiments/libheif-js) (LGPL-3.0), a WebAssembly build of libheif and libde265. You may swap in your own version.

The app uses two files from that package:

| File                        | Where it ends up in the build             |
| --------------------------- | ----------------------------------------- |
| `libheif-wasm/libheif.js`   | Bundled into `assets/convert.worker-*.js` |
| `libheif-wasm/libheif.wasm` | Its own file, `assets/libheif-*.wasm`     |

## Steps

1. Build or download your version of libheif-js, with the same two files.
2. Point npm at it: `npm install ../path/to/your/libheif-js`
3. Run `npm run build`, then `npm run check`.
4. Serve `dist/` with the headers in `public/_headers`.

The app calls `HeifDecoder().decode()`, then `get_width`, `get_height`, `is_primary` and `display` on each image (see `src/engine/image/codecs.ts`).
