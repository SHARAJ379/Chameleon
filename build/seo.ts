import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { FAQ } from '../src/app/home/faq.ts';
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  PRIVACY_DESCRIPTION,
  PRIVACY_TITLE,
  SITE_URL,
} from '../src/app/site.ts';
import { TOOLS } from '../src/app/tools.ts';

export interface Page {
  /** Without the leading slash. Empty for the home page. */
  path: string;
  title: string;
  description: string;
}

/** Every address worth finding in a search. */
export function pages(presetsFolder: string): [Page, ...Page[]] {
  const presets = readdirSync(presetsFolder)
    .filter((file) => file.endsWith('.json'))
    .map(
      (file) =>
        JSON.parse(readFileSync(`${presetsFolder}/${file}`, 'utf8')) as {
          id: string;
          name: string;
        },
    );
  return [
    { path: '', title: HOME_TITLE, description: HOME_DESCRIPTION },
    ...TOOLS.filter(({ path }) => path !== '').map(({ path, name, about }) => ({
      path,
      title: `${name} | Chameleon`,
      description: `${about} Free, and done on your device: your files are never uploaded.`,
    })),
    ...presets.map(({ id, name }) => ({
      path: `presets/${id}`,
      title: `${name} | Chameleon`,
      description: `${name}: size a file to the official requirements on your own device, without uploading it.`,
    })),
    {
      path: 'privacy',
      title: `${PRIVACY_TITLE} | Chameleon`,
      description: PRIVACY_DESCRIPTION,
    },
  ];
}

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export function headTags({ path, title, description }: Page): string {
  const url = `${SITE_URL}/${path}`;
  const image = `${SITE_URL}/social-preview.png`;
  const meta = (key: 'name' | 'property', name: string, content: string) =>
    `<meta ${key}="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(title)}</title>`,
    meta('name', 'description', description),
    `<link rel="canonical" href="${escape(url)}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'Chameleon'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', '1280'),
    meta('property', 'og:image:height', '640'),
    meta(
      'property',
      'og:image:alt',
      'The Chameleon mascot looking over a ledge, in front of four colored bands',
    ),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
    meta('name', 'twitter:image', image),
    ...(path === '' ? [structuredData()] : []),
  ].join('\n    ');
}

/** A data block, not a script that runs, so the security policy has nothing to allow. */
function structuredData(): string {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'Chameleon',
        url: `${SITE_URL}/`,
        description: HOME_DESCRIPTION,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        license: 'https://opensource.org/license/mit',
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;
}

/** What the host sends, with status 404, for an address that doesn't exist. */
const NOT_FOUND_TAGS = `<title>Page not found | Chameleon</title>
    <meta name="robots" content="noindex" />`;

const START = '<!-- page tags -->';
const END = '<!-- /page tags -->';
const wrap = (page: Page) => `${START}\n    ${headTags(page)}\n    ${END}`;

function notFound(before: string, after: string): string {
  const message =
    '<noscript>\n      <h1>There’s no page at this address.</h1>\n      <p><a href="/">Go to the home page</a></p>\n    </noscript>';
  const page = before + NOT_FOUND_TAGS + after;
  const html = page.replace(/<noscript>[^]*<\/noscript>/, message);
  if (html === page) throw new Error('index.html has no <noscript>');
  return html;
}

/**
 * Fills in the tags in index.html, and writes a copy of it for every other address, so that each has
 * its own title and canonical address without running any script. Also writes sitemap.xml.
 */
export function seo(presetsFolder: string): Plugin {
  const all = pages(presetsFolder);
  const [home, ...others] = all;
  return {
    name: 'chameleon:seo',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!html.includes(START)) throw new Error(`index.html has no ${START}`);
        return html.replace(START, () => wrap(home));
      },
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset') throw new Error('The build has no index.html');
        const html = String(index.source);
        const [before, rest] = html.split(START);
        const after = rest?.split(END)[1];
        if (before === undefined || after === undefined) throw new Error('The page tags are gone');
        for (const page of others) {
          const source = before + wrap(page) + after;
          this.emitFile({ type: 'asset', fileName: `${page.path}.html`, source });
        }
        this.emitFile({ type: 'asset', fileName: '404.html', source: notFound(before, after) });
        const urls = all.map(({ path }) => `  <url><loc>${SITE_URL}/${path}</loc></url>`);
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
        });
      },
    },
  };
}
