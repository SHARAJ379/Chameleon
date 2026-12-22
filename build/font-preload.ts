import type { Plugin } from 'vite';

/** The two files that English text uses. The page downloads them either way. */
const FONTS = [
  /bricolage-grotesque-latin-opsz-normal-[\w-]+\.woff2$/,
  /instrument-sans-latin-wght-normal-[\w-]+\.woff2$/,
];

/**
 * Asks for the fonts along with the script, not after it, so that text is first drawn in its real
 * font. Otherwise the headline wraps differently once the font arrives, and the page jumps.
 */
export function fontPreload(): Plugin {
  return {
    name: 'chameleon:font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        const files = Object.keys(bundle ?? {});
        return FONTS.map((font) => {
          const file = files.find((name) => font.test(name));
          if (file === undefined) throw new Error(`No font matches ${String(font)}`);
          return {
            tag: 'link',
            attrs: {
              rel: 'preload',
              as: 'font',
              type: 'font/woff2',
              href: `/${file}`,
              crossorigin: true,
            },
            injectTo: 'head',
          };
        });
      },
    },
  };
}
