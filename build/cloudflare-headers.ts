import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export interface HeaderRule {
  readonly pattern: string;
  readonly headers: [name: string, value: string][];
}

/**
 * Parses the part of Cloudflare's `_headers` syntax this project uses: paths with `*` wildcards,
 * followed by indented `Name: value` lines. Anything else throws, so the preview server can never
 * quietly disagree with production.
 */
export function parseHeaders(source: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    const text = line.trim();
    if (text === '' || text.startsWith('#')) continue;

    if (!/^\s/.test(line)) {
      if (!text.startsWith('/') || text.includes(':')) {
        throw new Error(`_headers line ${String(index + 1)}: unsupported path "${text}"`);
      }
      rules.push({ pattern: text, headers: [] });
      continue;
    }

    const rule = rules.at(-1);
    const colon = text.indexOf(':');
    if (!rule || colon < 1) {
      throw new Error(
        `_headers line ${String(index + 1)}: expected "Name: value" under a path, got "${text}"`,
      );
    }
    rule.headers.push([text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim()]);
  }
  return rules;
}

/** Cloudflare applies every matching rule and joins repeated headers with a comma. */
export function headersFor(rules: readonly HeaderRule[], pathname: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const { pattern, headers } of rules) {
    if (!matches(pattern, pathname)) continue;
    for (const [name, value] of headers) {
      const existing = result.get(name);
      result.set(name, existing === undefined ? value : `${existing}, ${value}`);
    }
  }
  return result;
}

function matches(pattern: string, pathname: string): boolean {
  const source = pattern.split('*').map(escapeRegExp).join('.*');
  return new RegExp(`^${source}$`).test(pathname);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

/** Makes `vite preview` send the production headers, so the e2e tests run under the real CSP. */
export function previewHeaders(file: string): Plugin {
  return {
    name: 'chameleon:preview-headers',
    configurePreviewServer(server) {
      const rules = parseHeaders(readFileSync(file, 'utf8'));
      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? '/', 'http://localhost');
        for (const [name, value] of headersFor(rules, pathname)) response.setHeader(name, value);
        next();
      });
    },
  };
}
