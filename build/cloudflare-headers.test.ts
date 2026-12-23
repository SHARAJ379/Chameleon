import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headersFor, parseHeaders } from './cloudflare-headers.ts';

describe('parseHeaders', () => {
  it('reads paths, headers and comments', () => {
    const rules = parseHeaders(
      '# comment\n/*\n  X-One: a: b\n\n/assets/*\r\n  Cache-Control: no-cache\r\n',
    );
    expect(rules).toEqual([
      { pattern: '/*', headers: [['x-one', 'a: b']] },
      { pattern: '/assets/*', headers: [['cache-control', 'no-cache']] },
    ]);
  });

  it.each([
    ['a header with no path', '  X-One: a'],
    ['a header with no colon', '/*\n  X-One'],
    ['placeholders', '/:page\n  X-One: a'],
    ['absolute URLs', 'https://example.com/*\n  X-One: a'],
  ])('rejects %s instead of ignoring it', (_, source) => {
    expect(() => parseHeaders(source)).toThrow(/_headers line \d/);
  });
});

describe('headersFor', () => {
  const rules = parseHeaders('/*\n  X-All: 1\n/a.b/*\n  X-All: 2\n  X-Some: 3');

  it('joins repeated headers the way Cloudflare does', () => {
    expect(Object.fromEntries(headersFor(rules, '/a.b/c'))).toEqual({
      'x-all': '1, 2',
      'x-some': '3',
    });
  });

  it('treats dots in a path literally', () => {
    expect(Object.fromEntries(headersFor(rules, '/aXb/c'))).toEqual({ 'x-all': '1' });
  });
});

describe('the production policy in public/_headers', () => {
  const rules = parseHeaders(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'));
  const policy = headersFor(rules, '/').get('content-security-policy') ?? '';
  const directives = new Map(
    policy.split(';').map((directive) => {
      const [name = '', ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }),
  );

  it('only ever allows this origin, blobs and WebAssembly', () => {
    const allowed = new Set(["'self'", "'none'", 'blob:', "'wasm-unsafe-eval'"]);
    const others = [...directives.values()].flat().filter((source) => !allowed.has(source));
    expect(others).toEqual([]);
  });

  it('limits network connections to this origin and blocks plugins and framing', () => {
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('connect-src')).toEqual(["'self'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
  });

  it('never lets a missing file be kept, since Cloudflare sends these with a 404 too', () => {
    expect(headersFor(rules, '/assets/missing.js').has('cache-control')).toBe(false);
  });

  it('fits the 2,000 character limit Cloudflare puts on each line', () => {
    for (const { headers } of rules) {
      for (const [name, value] of headers) expect(name.length + value.length).toBeLessThan(1990);
    }
  });
});
