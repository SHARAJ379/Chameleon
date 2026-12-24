import { watch } from '@/workers/patience.ts';

/** Seconds without a single byte before a download is given up. */
const SILENCE = 20;

/** The whole file. Takes as long as it needs while bytes keep coming, and never waits for nothing. */
async function once(url: string): Promise<ArrayBuffer> {
  const stop = new AbortController();
  const silence = watch(SILENCE, () => {
    stop.abort();
  });
  try {
    const response = await fetch(url, { signal: stop.signal });
    if (!response.ok || response.body === null) throw new Error(`Could not load ${url}`);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      silence.heard();
      parts.push(value);
    }
    return await new Blob(parts).arrayBuffer();
  } finally {
    silence.stop();
  }
}

/** Tries a second time before it fails. */
export const download = (url: string): Promise<ArrayBuffer> => once(url).catch(() => once(url));

/**
 * Compiles while downloading, which is quickest. WebKit now and then takes a complete file for one
 * that is cut short when it does that, so a failure is followed by a download of the whole file.
 */
export async function compile(url: string): Promise<WebAssembly.Module> {
  const stop = new AbortController();
  let silence;
  const response = fetch(url, { signal: stop.signal });
  // The compiler reports it. Without this, the browser would too if it stops listening first.
  response.catch(() => undefined);
  try {
    return await Promise.race([
      WebAssembly.compileStreaming(response),
      new Promise<never>((_, reject) => {
        silence = watch(SILENCE, () => {
          reject(new Error('Too slow'));
        });
      }),
    ]);
  } catch {
    stop.abort();
    return await WebAssembly.compile(await download(url));
  } finally {
    (silence as ReturnType<typeof watch> | undefined)?.stop();
  }
}
