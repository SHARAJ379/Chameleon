# Contributing to Chameleon

Thanks for helping. Small fixes can go straight to a pull request. For anything bigger, open an issue or a [discussion](https://github.com/SHARAJ379/Chameleon/discussions) first, so nobody builds something that can't be merged.

## Set up

You need Node.js 22.22 or newer.

```bash
npm install
npx playwright install   # once, for the browser tests
npm run dev
```

Before you open a pull request, run `npm run check`. It runs the same checks as CI. `npm run format` fixes formatting.

## Ground rules

1. **Files never leave the device.** No uploads, analytics, third-party scripts or CDN assets. If a change needs a looser rule in `public/_headers`, explain why in the pull request.
2. **Errors are honest.** If a conversion fails or loses something, say so plainly. Never hand over a broken file.
3. **Heavy work stays off the main thread.** Conversion code belongs in a Web Worker.
4. **Types are strict.** No `any`, and no lint rules switched off without a comment saying why.
5. **Everyone can use it.** Changes must work with a keyboard, meet WCAG AA, fit a 360px screen and respect reduced motion.

## Adding a dependency

Name it in the pull request, with its license and size. MIT, Apache-2.0, BSD and ISC are fine. GPL and AGPL are not. Anything else needs the maintainer's agreement and an entry in `scripts/license-policy.ts`.

Then run `npm run licenses` and commit the updated `THIRD_PARTY_LICENSES`.

## Adding a preset

A preset is one JSON file in [`src/presets/`](src/presets). Copy a similar one and change it. The fields are described in [`types.ts`](src/presets/types.ts), and `npm test` checks every file against [`schema.ts`](src/presets/schema.ts).

1. **Only official sources.** A notification, information bulletin, FAQ or instructions page from the body that runs the exam or form. Not coaching sites, blogs or resizer tools. If there is no official source, open a [preset request](https://github.com/SHARAJ379/Chameleon/issues/new?template=preset_request.yml) instead.
2. **Only what the source says.** If it gives no pixel size, leave `pixels` out. If it calls a value preferred, mark it `preferred`. If it contradicts itself or is unclear, say so in `notes`.
3. **Set `lastVerified`** to the day you read the source.
4. Open the pull request with the [preset template](.github/PULL_REQUEST_TEMPLATE/preset.md), by adding `?template=preset.md` to the address of the new pull request page.

## Changing the mascot or colors

The mascot lives in `src/ui/mascot/`, and the colors in `src/index.css`. The icons, README mascot and social card are drawn from them: run `npm run assets` and commit the result.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org), such as `feat: add BMP input` or `fix: keep transparency in PNG output`.

By contributing, you agree that your work is released under the [MIT license](LICENSE), and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
