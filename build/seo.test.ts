import { expect, test } from 'vitest';
import { REPO_URL } from '../src/app/links.ts';
import { TOOL_ICONS } from '../src/app/home/tool-icons.ts';
import { FAQ } from '../src/app/home/faq.ts';
import { SITE_URL, titleFor } from '../src/app/site.ts';
import { TOOLS } from '../src/app/tools.ts';
import { headTags, pages } from './seo.ts';

const all = pages('src/presets');

test('every page has its own address, title and description', () => {
  for (const key of ['path', 'title', 'description'] as const) {
    expect(new Set(all.map((page) => page[key])).size, key).toBe(all.length);
  }
});

test('each page names itself as the canonical address, and only the home page has the FAQ data', () => {
  for (const page of all) {
    const tags = headTags(page);
    expect(tags).toContain(`<link rel="canonical" href="${SITE_URL}/${page.path}" />`);
    expect(tags.includes('FAQPage'), page.path).toBe(page.path === '');
  }
});

test('text from data can’t break out of a tag', () => {
  const tags = headTags({ path: 'x', title: '"><script>', description: 'a & b' });
  expect(tags).not.toContain('"><script>');
  expect(tags).toContain('a &amp; b');
});

test('the browser shows the same titles as the built pages', () => {
  for (const page of all.filter(({ path }) => !path.startsWith('presets/'))) {
    expect(titleFor(`/${page.path}`)).toBe(page.title);
  }
});

test('every tool has an icon', () => {
  expect(Object.keys(TOOL_ICONS).sort()).toEqual(TOOLS.map(({ path }) => path).sort());
});

test('the FAQ says who made this, and links to the project', () => {
  const entry = FAQ.find(({ question }) => question === 'Who made this and why?');
  expect(entry?.answer).toContain('open-source student project');
  expect(entry?.link?.href).toBe(REPO_URL);
});
