# Architecture

Chameleon is a static site. It has no backend, so there is nothing to upload to, log in to or breach.

Parts marked **planned** describe code that doesn't exist yet.

## Source layout

| Folder         | Job                                                   | Status |
| -------------- | ----------------------------------------------------- | ------ |
| `src/app/`     | Pages, routing, offline support                       | Exists |
| `src/ui/`      | Components, theme, mascot. shadcn/ui in `primitives/` | Exists |
| `src/engine/`  | Conversion code, one module per format family         | Exists |
| `src/workers/` | The Web Worker pool                                   | Exists |
| `src/presets/` | Exam and form presets as JSON                         | Exists |
| `build/`       | Vite plugins                                          | Exists |
| `scripts/`     | License check, asset generation                       | Exists |

## How a conversion runs

```mermaid
flowchart LR
  file[File] --> registry{Capability registry}
  registry -->|valid outputs only| ui[Options]
  ui --> pool[Worker pool]
  pool --> engine[Engine module]
  engine --> check[Re-open and check the result]
  check -->|good| download[Download]
  check -->|bad| error[Plain-language error]
```

Every engine module has the same shape, so the worker pool and the UI don't need to know about formats:

```ts
convert(input: File, options: Options, onProgress): Promise<Result | ConversionError>
```

Expected failures, such as a corrupt file, are returned as a `ConversionError`. Only bugs throw.

## Security headers

`public/_headers` is the single source. Cloudflare serves it in production, and `build/cloudflare-headers.ts` applies the same file to `npm run preview`. The browser tests run against that preview, so they test the real policy.

| Rule                                                         | Why                                                                                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `connect-src 'self'`                                         | No connections to other servers. It can't be `'none'`: offline support and WebAssembly load the app's own files. |
| `script-src 'self' 'wasm-unsafe-eval'`                       | No inline or third-party scripts. The second part allows WebAssembly only, not `eval()`.                         |
| `worker-src 'self'`                                          | Workers come only from the app's own files.                                                                      |
| `style-src 'self'`                                           | No inline styles in HTML. This is also why `assetsInlineLimit` is 0.                                             |
| `object-src`, `frame-src`, `form-action`: `'none'`           | Not used, so not allowed.                                                                                        |
| `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy` | Isolate the page, which multi-threaded WebAssembly requires.                                                     |

`connect-src 'self'` still allows requests to the site's own address. The host only serves files, so there is nothing there to receive one, and a browser test checks that no request is made at all during a conversion.

## Images

- Codecs are loaded and compiled when files are added, so converting makes no requests.
- The worker is a single file, because WebKit doesn't serve a worker's imports from the offline copy.
- Above 2 million pixels, JPG and WebP use quicker settings (`EncodeOptions.quick`). Only the converter asks for them, and under a size limit only from quality 75, because they cost more size at low quality. PDFs and presets always use the thorough ones.
- A size limit for a large picture is searched for on a patchwork of small tiles from all over it, then confirmed at the real size (`large-target.ts`). Tiles keep the grain of the full picture. A shrunken copy doesn't, and its estimates can be off by three times.
- Every result is opened again before it is offered.

## PDFs

- A second worker does all PDF work. It is reused, and replaced only when a job is cancelled.
- @cantoo/pdf-lib edits documents; pdf.js draws them. pdf.js runs inside that worker, and gets its fonts and decoders from one packed file (`build/pdf-assets.ts`), so it never fetches anything.
- Light compression re-encodes the pictures in place and removes metadata and unused objects. Strong and grayscale redraw each page as a picture.
- Every new PDF is opened again, and its pages counted, before it is offered.

## Presets

- A preset is data: a JSON file in `src/presets/`. `schema.ts` (zod, used only by the tests) checks every one, including its source and date.
- `validate.ts` judges facts read back from a finished file's bytes, never the settings used to make it.
- Pictures are cropped, sized as the preset says, then saved at the quality that fits. The DPI is written into the JPG header.
- A KB is counted as 1024 bytes for a minimum and 1000 for a maximum, because sources don't say which they mean.
- Documents that already fit are left untouched. PDFs that are too big go through the compress engine.
- A PDF under a preset's minimum gets filler only when the person asks for it. It is an unused object inside the document (`pdf/pad.ts`), not bytes after its end, which some checkers reject.
- The preset pages share the image converter's worker file, for the same offline reason.

## Offline

Workbox saves every built file on the first visit. The "Works offline" badge appears only once that has finished.

Updates wait for the user to choose "Reload". Reloading automatically could throw away files someone is working on. When one tab updates, the others follow only if nothing is open in them. The message is at the bottom edge of the screen, or below the files once there are any, because Convert is at the bottom edge then.

The list of files to save includes a hash of each one's content (`build/integrity.ts`). The browser refuses a file that doesn't match, and then saves nothing, so a copy never mixes two versions. The one from before stays in use until the new one is whole.

## Missing files

For a few seconds after a deploy, some of Cloudflare's servers have the new version and some the old one, so a page can ask for a script that isn't there.

- **Missing means 404.** Every page has its own HTML file, so `wrangler.jsonc` answers anything else with `404.html` and status 404. `build/cloudflare-routes.ts` makes `npm run preview` do the same.
- **A 404 is never kept.** Cloudflare applies `_headers` rules to 404s too, so `/assets/*` has no long caching.
- **`public/recover.js` recovers.** It loads before everything else and doesn't need the app. If a script or stylesheet is missing, it checks that the server has a whole version again and reloads, once. The browser itself says whether a page load was a reload, so nothing is stored. If it can't reload, it shows a message with a button.
- **It never reloads by itself once a page is in use:** after any typing, changed setting, opened file or drawing. The open page also stays as it is (`src/app/part.ts`). A tool that takes input another way must set `data-in-use` on `<html>`.

## Page tags

`build/seo.ts` fills in the title, description, canonical address and sharing tags in `index.html`, and writes a copy of it for every other address, along with `sitemap.xml`. Search engines and link previews then get the right tags without running a script. The home page's questions and its structured data both come from `src/app/home/faq.ts`. The copies are left out of the offline save, where `index.html` serves every address. If the site moves, change `SITE_URL` in `src/app/site.ts` and the address in `public/robots.txt`.

`src/app/privacy-page.tsx` describes what is stored, requested and logged. Update it in the same change as anything that alters those.

## Look

- **Skin.** Each output format has a color, set by `data-skin` on `<html>`. The variable switches at once, and large areas in that color fade by themselves: easing it on `<html>` would restyle the whole page in every frame.
- **Pip**, the mascot, is drawn from numbers in `src/ui/mascot/pip-pose.ts`. `pip-motion.ts` moves those numbers on springs, and only runs while something moves. A color change travels from head to tail, using the `data-wave` delays, and the lines on the belly are set differently for each format.
- **Catching a file.** `src/app/converter/pip-stage.tsx` connects Pip to the drop zone. The file is added first, so nothing waits for the show. Until it is swallowed, `worn` in `src/ui/appearance.ts` puts the file's own color on Pip and the panel; the chosen format doesn't change. With reduced motion there is no tongue, and poses change without movement. Once for each time that the site is opened, a small cloud drifts by, and the same tongue gets it. It waits until Pip has nothing else to do, and a file chases it away.
- **From one tool to the next.** `src/app/wipe.tsx` puts a sheet of color over the new page in the same frame in which the page appears, and lets it sweep off. The page doesn't wait for it, and taps go through it. The browser's own view transitions aren't used, because each browser loses taps at some point of them.
- **The home page** below the converter is one separate chunk, `src/app/home/more.tsx`, so the converter comes first. Each section is a `Ground`: as wide as the screen, in a color of its own, with its piece of the one branch. Pip wears exactly that color, so a thin edge around the skin holds the drawing together. The browser tests read the screen's pixels (`e2e/pixels.ts`): is the text easy to read, are any words on a drawing, and is Pip in one piece?
- **Pip's journey** down the home page is CSS that follows the scrolling, in `src/app/home/journey.css`. Nothing changes how the page scrolls. Every section has a climbing Pip of its own at the same place on the screen and shows only what is inside its edges, so his color changes exactly where the sections meet. “How it works” is a sticky picture that stays for about one screen, or half of one on a phone. `use-journey.ts` switches all this on. In browsers without scroll-driven animations it plays the same movements step by step, with an `IntersectionObserver`. With reduced motion or on paper it stays off, and every section is a finished still picture.
- **The moving pictures** on the big tiles and beside the exam presets are drawn as they look at the end, in `tile-art.tsx` and `exams.tsx`. Reduced motion, paper and browsers that can't do more show exactly that. Each part that moves says in CSS from when to when, and `moving-pictures.css` ties that to the scrolling. `use-moving-pictures.ts` switches it on. In browsers without scroll-driven animations it plays each picture once, when it is reached.
- **Checking the movement.** `node scripts/record-pip.ts <folder>` writes every frame as a picture.
- **Convert stays in reach.** Its bar is `sticky` inside the settings, so it can only ever be on top of a setting: not of Pip, the files or the privacy panel. It goes back below them while a number is typed with a keyboard on the screen (`use-typing.ts`), stays clear of a phone's home indicator, and sits above the message of `recover.js`. After a press the page moves to the file, and stops as soon as the person scrolls (`glide.ts`).
- **Units stay with their number.** Text from the engine or a preset goes through `unbroken` in `src/app/units.ts`, so that "597 KB" or "4000 × 3000" is never split over two lines. The browser tests look for any that could be.
- **Leaf corners.** Two opposite corners are round and two are nearly square. It's the only corner style.
- **Reordering.** Dragging uses dnd-kit. The keyboard doesn't: its version works out places from the scroll position, which goes wrong while the page is still scrolling. `src/app/pdf/sortable.tsx` counts places instead.
- **Theme.** Light, unless dark was chosen with the switch; the system's preference isn't used. `public/theme-init.js` sets it before first paint. It's a separate file because the policy blocks inline scripts.

To add a format color, add a `data-skin` rule in `src/index.css` and an entry in `SKINS`. The browser tests then check its contrast in both themes.

## Tests

| Kind    | Where                       | Covers                                                                                    |
| ------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| Unit    | `*.test.ts` beside the code | Header parsing, the security policy, license rules                                        |
| Engine  | `src/engine/`               | Golden images for all 28 pairs, metadata removal, target size, damaged files              |
| Browser | `e2e/`, on three engines    | Flows, accessibility, layout from 360px, no outside requests, working with the server off |

Every browser test also fails on any console warning or error.

`npm run test:live` checks the deployed site. It first waits until the site says it was built from the commit you have checked out (`/version.json`), and every file matches the site's own offline list, five times in a row.

## Dependencies

Versions are exact, and the lockfile is committed. `scripts/license-policy.ts` holds the allowed licenses and each agreed exception, and CI checks every installed package against it.

- **TypeScript stays on 6.0** until typescript-eslint supports 7.
- **`glob` is overridden** for `workbox-build`, which still asks for a version with known vulnerabilities. Remove the override once Workbox updates.

## Deploying to Cloudflare Pages

Create a Pages project from the GitHub repository with these settings:

| Setting          | Value           |
| ---------------- | --------------- |
| Build command    | `npm run build` |
| Output directory | `dist`          |

The Node version comes from `.nvmrc`. Leave Cloudflare's Web Analytics off: it adds a tracking script, which the policy would block anyway.

GitHub Pages isn't supported, because it can't send these headers.
