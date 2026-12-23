import { get } from 'node:https';
import { integrityOf } from '../build/integrity.ts';
import { pages } from '../build/seo.ts';
import { currentCommit } from '../build/version.ts';

/*
 * Cloudflare says that a deploy is done a little before all of its network has switched. Tests that
 * start then can get a page from one version and a script from another. So this first waits until
 * the site is this commit, and every file on it belongs together, several times in a row.
 */
const ROUNDS = 5;
const PAUSE = 4_000;
const GIVE_UP = 10 * 60_000;
const AT_ONCE = 12;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const site = (process.env['LIVE_URL'] ?? '').replace(/\/$/, '');

/** Cloudflare's names for content that has been checked, so that it needn't be sent again. */
const checked = new Map<string, string>();

/** Each request has a connection of its own, so that it can reach a different server. */
function ask(path: string, etag?: string) {
  return new Promise<{ status: number; etag: string; body: Buffer }>((resolve, reject) => {
    const headers = etag === undefined ? {} : { 'If-None-Match': etag };
    const options = { agent: false, headers, timeout: 20_000 };
    const request = get(site + path, options, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('error', reject);
      response.on('end', () => {
        const { statusCode = 0, headers: sent } = response;
        resolve({ status: statusCode, etag: sent.etag ?? '', body: Buffer.concat(parts) });
      });
    });
    request.on('timeout', () => request.destroy(new Error(`${path}: no answer in 20 seconds`)));
    request.on('error', reject);
  });
}

async function read(path: string): Promise<string> {
  const { status, body } = await ask(path);
  if (status !== 200) throw new Error(`${path}: status ${String(status)}`);
  return body.toString('utf8');
}

async function checkFile(path: string, integrity: string): Promise<void> {
  const key = `${path} ${integrity}`;
  const { status, etag, body } = await ask(path, checked.get(key));
  // "Not modified": the same content as when it was checked.
  if (status === 304 && checked.has(key)) return;
  if (status !== 200) throw new Error(`${path}: status ${String(status)}`);
  if (integrityOf(body) !== integrity) throw new Error(`${path}: from another version`);
  if (etag !== '') checked.set(key, etag);
}

async function checkSite(commit: string): Promise<number> {
  const version = JSON.parse(await read('/version.json')) as { commit: string };
  if (version.commit !== commit) throw new Error(`the site is commit ${version.commit}`);

  // The site's own list of its files, with a hash of each one's content.
  const list = await read('/sw.js');
  const files = [...list.matchAll(/url:"([^"]+)",revision:[^,]+,integrity:"([^"]+)"/g)];
  if (files.length < 50) throw new Error(`the offline list has ${String(files.length)} files`);
  const entry = /src="(\/assets\/index-[^"]+\.js)"/.exec(await read('/'))?.[1];
  if (entry === undefined) throw new Error('the home page has no script');

  const checks = [
    ...files.map(
      ([, url = '', integrity = '']) =>
        () =>
          checkFile(url === 'index.html' ? '/' : `/${url}`, integrity),
    ),
    ...pages('src/presets').map(({ path }) => async () => {
      if (!(await read(`/${path}`)).includes(entry)) throw new Error(`/${path}: another version`);
    }),
  ];
  const total = checks.length;
  const work = async () => {
    for (let check = checks.shift(); check !== undefined; check = checks.shift()) await check();
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return total;
}

export default async function waitUntilLive(): Promise<void> {
  const commit = currentCommit();
  const started = Date.now();
  for (let good = 0; good < ROUNDS;) {
    const seconds = () => `${String(Math.round((Date.now() - started) / 1000))}s`;
    try {
      const total = await checkSite(commit);
      good++;
      console.log(
        `${seconds()}: ${String(total)} files and pages belong together (${String(good)} of ${String(ROUNDS)})`,
      );
    } catch (error) {
      good = 0;
      const reason = error instanceof Error ? error.message : String(error);
      console.log(`${seconds()}: not ready: ${reason}`);
      if (Date.now() - started > GIVE_UP) {
        throw new Error(`The live site never became commit ${commit}. Last: ${reason}`, {
          cause: error,
        });
      }
    }
    if (good < ROUNDS) await sleep(PAUSE);
  }
}
