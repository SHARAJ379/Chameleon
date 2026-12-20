/**
 * Checks every installed package against the license policy, then writes THIRD_PARTY_LICENSES.
 * With --check it only compares, and fails if the file is out of date.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { policyProblem } from './license-policy.ts';

interface LockedPackage {
  version?: string;
  license?: string;
  dev?: boolean;
  devOptional?: boolean;
}

interface Notice {
  title: string;
  text: string;
}

const OUTPUT = 'THIRD_PARTY_LICENSES';

/** Installed as build tools, but part of their code ends up in the built app. */
const SHIPPED_BY_BUILD_TOOLS = /^(tailwindcss|workbox-(core|precaching|routing|strategies))$/;

/** Installed for running in Node, which the app never does. */
const NEVER_BUNDLED = '@napi-rs/';
/** pdf.js ships fonts and decoders that each have a notice of their own. */
const ASSET_NOTICE = /^(cmaps|standard_fonts|wasm|iccs)\/LICENSE/;

const SHADCN: Notice = {
  title: 'shadcn/ui (component code adapted in src/ui/primitives)',
  text: readFileSync(new URL('./shadcn-license.txt', import.meta.url), 'utf8').trim(),
};

const lockfile = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, LockedPackage>;
};

const problems: string[] = [];
/** For code inside compiled files, whose notices the npm packages leave out. */
const BY_HAND: Notice[] = [
  ['AVIF codec libraries', 'avif-codecs.txt'],
  ['libde265 (inside libheif-js)', 'libde265.txt'],
].map(([title = '', file = '']) => ({
  title,
  text: normalize(readFileSync(new URL(`./notices/${file}`, import.meta.url), 'utf8')).trim(),
}));

const notices: Notice[] = [SHADCN, ...BY_HAND];

for (const [path, locked] of Object.entries(lockfile.packages)) {
  if (path === '') continue;
  const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const isDevOnly = locked.dev === true || locked.devOptional === true;
  const shipped = !isDevOnly || SHIPPED_BY_BUILD_TOOLS.test(name);
  const title = `${name}@${locked.version ?? 'unknown'}`;

  const problem = policyProblem({ name, license: locked.license, shipped });
  if (problem !== null) problems.push(`${title} ${problem}`);

  // Optional packages for other platforms aren't installed. pdf.js lists a Node-only canvas.
  if (name.startsWith(NEVER_BUNDLED) || !existsSync(path)) continue;

  // Type packages are erased by the compiler, so none of their code ships.
  if (shipped && !name.startsWith('@types/')) {
    notices.push({ title, text: licenseText(path, locked.license ?? 'unknown') });
    notices.push(...codecNotices(path, title));
  }
}

if (problems.length > 0) {
  console.error(`License policy problems:\n${problems.map((line) => `  ${line}`).join('\n')}`);
  process.exit(1);
}

const output = render(notices);
if (!process.argv.includes('--check')) {
  writeFileSync(OUTPUT, output);
  console.log(`Wrote ${OUTPUT}: ${String(notices.length)} packages.`);
} else if (!existsSync(OUTPUT) || normalize(readFileSync(OUTPUT, 'utf8')) !== output) {
  console.error(`${OUTPUT} is out of date. Run "npm run licenses" and commit the result.`);
  process.exit(1);
} else {
  console.log(`Licenses are fine, and ${OUTPUT} is up to date.`);
}

/** Some packages wrap a C or Rust library, and ship its notice separately. */
function codecNotices(path: string, title: string): Notice[] {
  return readdirSync(path, { recursive: true, encoding: 'utf8' })
    .filter((entry) => {
      const file = entry.replaceAll('\\', '/');
      // libheif's full file holds the GPL text that its LGPL license builds on.
      return (
        file.endsWith('LICENSE.codec.md') ||
        file === 'libheif-wasm/LICENSE' ||
        ASSET_NOTICE.test(file)
      );
    })
    .sort(byCodePoint)
    .map((entry) => ({
      title: `${title} (${entry.replaceAll('\\', '/')})`,
      text: normalize(readFileSync(join(path, entry), 'utf8')).trim(),
    }));
}

function licenseText(path: string, license: string): string {
  const file = readdirSync(path).find((entry) => /^licen[cs]e(\.(md|txt))?$/i.test(entry));
  if (file !== undefined) return normalize(readFileSync(join(path, file), 'utf8')).trim();

  const { author } = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')) as {
    author?: string | { name?: string };
  };
  const holder = typeof author === 'string' ? author : author?.name;
  return `Licensed under ${license}${holder === undefined ? '' : ` by ${holder}`}. The package includes no license file.`;
}

/** Groups packages that share the same text, so it appears once. */
function render(all: Notice[]): string {
  const titlesByText = new Map<string, string[]>();
  for (const { title, text } of all) {
    titlesByText.set(text, [...(titlesByText.get(text) ?? []), title]);
  }
  const sections = [...titlesByText]
    .map(([text, titles]) => ({ text, titles: titles.sort(byCodePoint) }))
    .sort((a, b) => byCodePoint(a.titles[0] ?? '', b.titles[0] ?? ''))
    .map(({ text, titles }) => `${titles.join('\n')}\n\n${text}\n`);
  const intro =
    'Chameleon includes code and fonts from the projects below. Thank you to everyone who made them.\n' +
    'This file is generated by "npm run licenses".\n\n' +
    'HEIC photos are opened with libheif-js (which contains libheif and libde265). It is licensed\n' +
    'under the GNU Lesser General Public License, version 3 (LGPL-3.0); the full texts are below.\n' +
    'Source: https://github.com/catdad-experiments/libheif-js\n' +
    'To replace it, see docs/REPLACING-THE-HEIC-DECODER.md in the project repository.\n';
  return [intro, ...sections].join(`\n${'-'.repeat(80)}\n\n`);
}

function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function normalize(text: string): string {
  return text.replaceAll('\r\n', '\n');
}
