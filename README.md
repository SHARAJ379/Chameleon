<div align="center">

<img src="docs/assets/mascot.svg" alt="Pip, the Chameleon mascot, holding on to an edge and changing color" width="340">

# Chameleon: the private file converter

**Convert your files without uploading them.**

[![CI](https://github.com/SHARAJ379/Chameleon/actions/workflows/ci.yml/badge.svg)](https://github.com/SHARAJ379/Chameleon/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-5bd47d?labelColor=10231b)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-fab13f?labelColor=10231b)](CONTRIBUTING.md)
[![No uploads](https://img.shields.io/badge/uploads-none-52c3f0?labelColor=10231b)](#-how-privacy-works)

</div>

<p align="center"><a href="https://chameleon.sharajrsudp.workers.dev"><img src="https://img.shields.io/badge/Try%20it-open%20Chameleon-5bd47d?style=for-the-badge&labelColor=10231b" alt="Try it: open Chameleon"></a></p>

<p align="center">
  <img src="docs/assets/demo.gif" alt="A 7.2 MB photo is dropped on Chameleon. Pip, the mascot, catches it with its tongue. The photo becomes a 631 KB WebP, 91% smaller, and the page says 0 bytes uploaded." width="800">
</p>

<p align="center"><sub>Recorded on the live site, in real time. <a href="docs/DEMO.md">How it was made, and whose photo it is</a>.</sub></p>

> [!NOTE]
> **Version 1 is feature-complete.** Image tools, PDF tools and exam presets work today. Until launch, only fixes go in. Scan to PDF, documents, audio and video are planned for later.

## 🦎 Why

Most online converters send your file to a server, convert it there and send it back. Chameleon brings the converter to your file instead.

|                   | Typical upload-based converter | Chameleon                       |
| ----------------- | ------------------------------ | ------------------------------- |
| **Signup**        | Often, for larger files        | Never                           |
| **Uploads**       | Your file goes to their server | None. Files stay on your device |
| **Ads**           | Common                         | None                            |
| **Tracking**      | Common                         | No analytics or trackers        |
| **File limits**   | Often capped unless you pay    | 100 MB a file, free             |
| **Works offline** | Usually not                    | Yes, after the first visit      |

## ✨ Features

### 🧱 Phase 0: Foundations

- [x] Installable app that works fully offline after one visit
- [x] Strict security policy that blocks the app from connecting to any other server
- [x] Light and dark themes, and a color that shifts with the format you pick
- [x] Pip, a mascot that catches the pictures you drop. It keeps still if your device asks for less motion
- [x] Accessibility checks (WCAG AA) on Chromium, Firefox and WebKit

### 🖼️ Phase 1: Images

- [x] JPG, PNG, WebP, AVIF, GIF, BMP and HEIC to JPG, PNG, WebP or AVIF
- [x] Resize by pixels or percent, and set the quality
- [x] "Keep it under X KB" target size
- [x] Grayscale, black and white, brightness and contrast
- [x] Location and camera details removed by default
- [x] Batch convert, then download everything as a ZIP

**Target size.** The result is never over your limit. JPG and WebP usually land at 90 to 100% of it. AVIF can land lower, because its sizes move in coarse steps: you get the highest quality that fits. PNG has no quality setting, so it can only shrink the dimensions.

**Known limits.** Animated files convert to the first frame. CMYK JPGs can't be opened. Colors are processed at 8 bits. WebP output needs Safari 16.4 or newer. See [animation](https://github.com/SHARAJ379/Chameleon/issues/5).

### 📄 Phase 2: PDF tools

- [x] Merge PDFs and pictures, in any order
- [x] Split by page range or into single pages
- [x] Reorder, turn and delete pages, with previews
- [x] Compress: Light keeps text and links, Strong redraws pages
- [x] PDF to JPG or PNG, and pictures to PDF
- [x] Grayscale PDF
- [x] Locked PDFs open with your password. Nothing tries to guess it

**Good to know.** Strong compression and grayscale turn pages into pictures, so text can't be selected afterward. Merging and splitting can drop bookmarks, and digital signatures stop being valid. Drawing pages needs Safari 16.4 or newer. PDF to text can lose letters in some files, most often vowel signs in scripts such as Kannada ([why](https://github.com/SHARAJ379/Chameleon/issues/55)).

### 🎓 Phase 3: Exam and form presets

- [x] 15 presets for photos, signatures, thumbprints and documents, each with its official source and date
- [x] A pass or fail checklist read back from the finished file
- [x] Crop by touch, mouse or keyboard
- [x] Passport photo sheets to print
- [ ] More presets, including ID proofs

### ✍️ Phase 4a: More PDF tools

- [x] Sign a PDF: draw, type or upload a signature, clean to a clear background, place it on any page
- [x] Signature maker, with a PNG sized for an exam signature preset
- [x] Page numbers: position, format, start number and page range
- [x] Watermark: text or picture, strength, turn, one or repeated, page range
- [x] Crop a PDF, on every page or page by page
- [x] Protect a PDF with a password (AES-256), and unlock one when you know the password. Nothing tries to guess it
- [x] PDF to text and Markdown. A scanned PDF has no text, and the app says so
- [x] Hidden details cleaner for pictures and PDFs: location, device, author, software and dates
- [x] Split PDF, Rotate PDF, Remove pages and Extract pages as tools of their own
- [x] One tool menu in five categories (Organize, Optimize, Convert, Edit, Security), with search
- [ ] Scan to PDF with your camera (planned, after launch)

**Good to know.** A signature here is a picture on the page, not a certified digital signature. Watermarks and crops are drawn or hidden, not removed: anyone with a PDF editor can undo them. The edit tools remove a PDF's hidden details by default, and show which ones, with a switch to keep them. A lock only protects the file while the password stays secret, and printing or copying limits are requests that some programs ignore. Typed signatures and watermark text use fonts built into the device or the PDF, so watermark text is Latin letters only.

### 📝 Phase 4: Documents and OCR (planned, open for contributors)

- [ ] Word to HTML, text and PDF (approximate, and labeled that way)
- [ ] Excel and CSV
- [ ] Text, Markdown and HTML to PDF
- [ ] Read text from images, in several languages

### 🎬 Phase 5: Audio and video (planned, open for contributors)

- [ ] Common audio and video formats

## 🔒 How privacy works

Chameleon is a set of plain files: a page, some code and some fonts. Your browser downloads them once, and from then on **the converting happens on your own device**. No server receives or processes your files.

Two things back that up:

- **The browser enforces it.** A [Content-Security-Policy](public/_headers) tells your browser to refuse connections from the app to any other server, even if a bug or a bad dependency tried to make one.
- **Tests check it.** Every change runs [tests](e2e/privacy.spec.ts) that fail if the app contacts another server, or if it stops working with the server switched off.

**Verify it yourself:**

1. Open the app, then open DevTools (<kbd>F12</kbd>) and choose the **Network** tab.
2. Use the app. Every request you see is for the app's own files, and none of them carries yours.
3. Wait for the "Works offline" badge, then turn on airplane mode and reload. It still works.

The app saves two things in your browser: your light or dark choice, and a copy of itself for offline use.

## 🎓 Exam and form presets

Form portals are strict: a few pixels or kilobytes out, and the upload is rejected. Pick a preset, drop your file, place the crop, and read the checklist.

**Requirements change every cycle. Always confirm with the official notification.** Every preset shows its source and the date it was last checked.

| Who                   | Presets                                 |
| --------------------- | --------------------------------------- |
| JEE Main 2027         | Photo, signature, Class 10 certificate  |
| NEET UG 2026          | Photo, signature                        |
| CUET UG 2026          | Photo, signature                        |
| SSC CGL 2026          | Signature                               |
| UPSC                  | Photo, triple signature                 |
| IBPS SO (CRP SPL-XVI) | Photo, signature, thumb impression      |
| Passport Seva         | Indian passport photo for online upload |
| DigiLocker            | Upload size and type                    |

Only the quality moves to reach a file size. If the size can't be reached at the preset's pixels, the result is a failure. You can choose other dimensions, after ticking a box that warns the portal may reject the file. It can't judge backgrounds, face size or ink color, so it lists those for you to check.

Not included yet, for lack of an official source: Aadhaar uploads, the US visa photo, the PAN e-Sign limits and the Indian printed passport photo ([#7 to #10](https://github.com/SHARAJ379/Chameleon/issues)).

### Preset sources and accuracy

- Every preset is written from an official notification, bulletin, FAQ or instructions page, and links to it. Never from coaching sites or resizer tools.
- **Last verified** is the day someone last compared the preset with that page. It doesn't mean the rules are unchanged since then.
- The checklist checks format, pixels, file size and color against what the source states. It can't promise that a portal will accept the file.
- Found something out of date? Press **Report outdated preset** on its page, or [open a request](https://github.com/SHARAJ379/Chameleon/issues/new?template=preset_request.yml) with a link to the current official page.

Each preset is a small JSON file in [`src/presets/`](src/presets). [Add one](CONTRIBUTING.md#adding-a-preset), or [request one](https://github.com/SHARAJ379/Chameleon/issues/new?template=preset_request.yml).

## 🚀 Quick start

You need [Node.js](https://nodejs.org) 22.22 or newer.

```bash
git clone https://github.com/SHARAJ379/Chameleon.git
cd Chameleon
npm install
npm run dev
```

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Starts the app with live reload                             |
| `npm run build`     | Checks types and builds into `dist/`                        |
| `npm run preview`   | Serves the build with the real security headers             |
| `npm test`          | Runs the unit tests                                         |
| `npm run test:e2e`  | Runs the browser tests against the build                    |
| `npm run check`     | Runs everything: lint, licenses, unit tests, build, browser |
| `npm run test:live` | Waits until `LIVE_URL` serves this commit, then checks it   |

The browser tests need a one-time download: `npx playwright install`.

## 🧰 Tech stack

React and TypeScript on Vite, styled with Tailwind CSS and shadcn/ui. Zustand holds state, vite-plugin-pwa handles offline use, and Vitest and Playwright do the testing. Images are converted by WebAssembly codecs inside Web Workers: [jSquash](https://github.com/jamsinclair/jSquash) (from Squoosh), [libheif](https://github.com/strukturag/libheif) with libde265 for HEIC ([libheif-js](https://github.com/catdad-experiments/libheif-js), LGPL-3.0), and [fflate](https://github.com/101arrowz/fflate) for ZIP files. PDFs use [pdf.js](https://github.com/mozilla/pdf.js), [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) and [dnd kit](https://dndkit.com) for reordering.

<details>
<summary><strong>Project structure</strong></summary>

```text
public/        Static files, including _headers (the security policy)
src/app/       Pages, routing and offline support
src/ui/        Components, theme and the mascot
src/engine/    Conversion code, one module per format family
src/workers/   The Web Worker pool
src/presets/   Exam and form presets, one JSON file each
build/         Vite plugins
scripts/       License check and asset generation
e2e/           Browser tests
docs/          Architecture notes and images
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces fit and why.

</details>

## 🗺️ Roadmap

| Phase | What                                                                                  | Status                         |
| ----- | ------------------------------------------------------------------------------------- | ------------------------------ |
| 0     | Foundations                                                                           | Done                           |
| 1     | Image converter                                                                       | Done                           |
| 2     | PDF tools                                                                             | Done                           |
| 3     | Exam and form presets                                                                 | Done                           |
| 4a-A  | Sign PDF, signature maker, page numbers, watermark, crop                              | Done                           |
| 4a-B  | Protect and unlock, PDF to text and Markdown, metadata cleaner, categorized tool menu | Done                           |
| 4a-C  | Scan to PDF                                                                           | Planned, after launch          |
| 4     | Documents and OCR                                                                     | Planned, open for contributors |
| 5     | Audio and video                                                                       | Planned, open for contributors |

### Wanted, with what "done" means

These are open for contributors. Each issue lists its acceptance criteria.

- [OCR for PDFs and images](https://github.com/SHARAJ379/Chameleon/issues/14): make scans searchable, on the device
- [Fill in PDF forms](https://github.com/SHARAJ379/Chameleon/issues/15)
- [Compare two PDFs](https://github.com/SHARAJ379/Chameleon/issues/16) (good first issue)
- [Repair a damaged PDF](https://github.com/SHARAJ379/Chameleon/issues/17) (good first issue)
- [Redact a PDF](https://github.com/SHARAJ379/Chameleon/issues/18): it has to really remove the content. Drawing a black box over text does not redact it, because the text is still in the file
- [Office formats, best effort](https://github.com/SHARAJ379/Chameleon/issues/19): approximate, and labeled that way

### Intentionally not planned

- **AI summarize and translate.** Doing it well needs either a server, which would mean your documents leave your device, or a very large model running in your browser. Chameleon's promise is that files never leave your device, so it will not send them to an AI service.
- **PDF/A conversion.** PDF/A is a promise that a file meets a strict standard. A browser tool can't check that promise against a trusted validator, and a file that wrongly claims PDF/A is worse than no file.
- **Full PDF editing.** Chameleon changes whole pages, labels and signatures. It is not a word processor for PDFs.

[Open issues](https://github.com/SHARAJ379/Chameleon/issues) list the known limitations, with what "done" means for each.

## 🤝 Contributing

Bug reports, ideas and pull requests are all welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the ground rules, and everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

**Adding a preset** takes one JSON file, an official source and no programming. See [the steps](CONTRIBUTING.md#adding-a-preset).

**HEIC decoder:** Chameleon uses [libheif-js](https://github.com/catdad-experiments/libheif-js), which is licensed under the **GNU LGPL 3.0**, not MIT. You can [replace it with your own build](docs/REPLACING-THE-HEIC-DECODER.md).

## 🛡️ Security

Found a way to make Chameleon leak data, or a file that breaks it in a dangerous way? Please [report it privately](https://github.com/SHARAJ379/Chameleon/security/advisories/new). [SECURITY.md](SECURITY.md) explains what to include.

## 📜 License and credits

Chameleon is [MIT licensed](LICENSE), and so is the mascot.

It stands on the work of many open-source projects, including [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com), [Radix](https://www.radix-ui.com), [Lucide](https://lucide.dev), [Zustand](https://zustand.docs.pmnd.rs) and [Workbox](https://developer.chrome.com/docs/workbox). The typefaces are [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Instrument Sans](https://github.com/Instrument/instrument-sans), under the SIL Open Font License. This software is based in part on the work of the Independent JPEG Group. Every license is in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).
