import { expect, test } from 'vitest';
import { routeFor } from './cloudflare-routes.ts';

const files = new Set([
  '/index.html',
  '/404.html',
  '/merge.html',
  '/presets.html',
  '/presets/neet.html',
  '/sw.js',
]);
const route = (path: string) => routeFor(path, (file) => files.has(file));

test.each([
  ['/', '/index.html'],
  ['/merge', '/merge.html'],
  ['/presets', '/presets.html'],
  ['/presets/neet', '/presets/neet.html'],
  ['/sw.js', '/sw.js'],
])('%s is served', (path, file) => {
  expect(route(path)).toEqual({ status: 200, file });
});

test.each([
  ['/index.html', '/'],
  ['/merge/', '/merge'],
  ['/merge.html', '/merge'],
  ['/presets/', '/presets'],
  ['/presets/neet/', '/presets/neet'],
])('%s leads to %s', (path, to) => {
  expect(route(path)).toEqual({ status: 307, to });
});

test.each(['/nope', '/nope/', '/presets/nope', '/assets/index-old.js'])('%s is a 404', (path) => {
  expect(route(path)).toEqual({ status: 404 });
});
