import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { get } from 'node:https';

/*
 * Cloudflare says that a deploy is done a little before all of its network has switched. Tests that
 * start then can get a page from one version and a script from another. So this first waits until the
 * site sends exactly the files in dist/, several times in a row.
 */
const ROUNDS = 5;
const PAUSE = 4_000;
const GIVE_UP = 10 * 60_000;
const AT_ONCE = 12;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

interface File {
  address: string;
  hash: string;
  /** Cloudflare's name for this exact content, once it has been seen and compared. */
  etag?: string;
}

function builtFiles(): File[] {
  return readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '_headers')
    .map((entry) => {
      const path = `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/');
      const address = path.replace(/^dist/, '').replace(/^\/index\.html$/, '/');
      return { address: address.replace(/\.html$/, ''), hash: hash(readFileSync(path)) };
    });
}

/** Each request has a connection of its own, so that it can reach a different server. */
function ask(url: string, etag?: string) {
  return new Promise<{ status: number; etag: string | undefined; body: Buffer }>(
    (resolve, reject) => {
      const headers = etag === undefined ? {} : { 'If-None-Match': etag };
      const request = get(url, { agent: false, headers, timeout: 20_000 }, (response) => {
        const parts: Buffer[] = [];
        response.on('data', (part: Buffer) => parts.push(part));
        response.on('error', reject);
        response.on('end', () => {
          resolve({
            status: response.statusCode ?? 0,
            etag: response.headers.etag,
            body: Buffer.concat(parts),
          });
        });
      });
      request.on('timeout', () => request.destroy(new Error('No answer in 20 seconds')));
      request.on('error', reject);
    },
  );
}

async function matches(site: string, file: File): Promise<boolean> {
  try {
    const answer = await ask(site + file.address, file.etag);
    // "Not modified": the same content as the time it was compared.
    if (answer.status === 304) return file.etag !== undefined;
    if (answer.status !== 200 || hash(answer.body) !== file.hash) return false;
    if (answer.etag !== undefined) file.etag = answer.etag;
    return true;
  } catch {
    return false;
  }
}

async function different(site: string, files: readonly File[]): Promise<string[]> {
  const found: string[] = [];
  const queue = [...files];
  const work = async () => {
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      if (!(await matches(site, file))) found.push(file.address);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return found;
}

export default async function waitUntilLive(): Promise<void> {
  const site = (process.env['LIVE_URL'] ?? '').replace(/\/$/, '');
  const files = builtFiles();
  const started = Date.now();
  let good = 0;
  while (good < ROUNDS) {
    const wrong = await different(site, files);
    good = wrong.length === 0 ? good + 1 : 0;
    const seconds = String(Math.round((Date.now() - started) / 1000));
    console.log(
      wrong.length === 0
        ? `${seconds}s: all ${String(files.length)} files match this build (${String(good)} of ${String(ROUNDS)})`
        : `${seconds}s: ${String(wrong.length)} of ${String(files.length)} files don’t match this build yet`,
    );
    if (good === ROUNDS) return;
    if (Date.now() - started > GIVE_UP) {
      throw new Error(
        `The live site isn’t this build. Is the same commit checked out? Different: ${wrong.slice(0, 5).join(', ')}`,
      );
    }
    await sleep(PAUSE);
  }
}
