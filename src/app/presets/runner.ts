import type { MakeResult, OpenResult } from '@/engine/preset/types.ts';
import type { ModuleName, Modules } from '@/engine/image/wasm.ts';
import type { Request, Response } from '@/workers/protocol.ts';
import { loadModules } from '../converter/wasm-files.ts';

/** Everything a preset might need, loaded before a file is chosen so that none needs a request. */
const MODULES: readonly ModuleName[] = [
  'jpgDecode',
  'jpgEncode',
  'png',
  'webpDecode',
  'avifDecode',
  'heicDecode',
  'resize',
];

let worker: Promise<Worker> | null = null;

function loadedWorker(): Promise<Worker> {
  worker ??= new Promise<Worker>((resolve, reject) => {
    const next = new Worker(new URL('../../workers/convert.worker.ts', import.meta.url), {
      type: 'module',
    });
    next.onmessage = () => {
      resolve(next);
    };
    next.onerror = () => {
      worker = null;
      reject(new Error('The converter did not load'));
    };
    next.postMessage({ type: 'prepare' } satisfies Request);
  });
  return worker;
}

export async function preparePresets(): Promise<void> {
  await Promise.all([loadedWorker(), loadModules(MODULES)]);
}

/** One job at a time, so each reply belongs to the job that is waiting. */
let queue: Promise<unknown> = Promise.resolve();

interface Replies {
  opened: OpenResult;
  made: MakeResult;
}

export function ask<Type extends keyof Replies>(
  expect: Type,
  build: (modules: Modules) => Request,
): Promise<Replies[Type]> {
  type Result = Replies[Type];
  const failed = (message: string) => ({ ok: false, code: 'crashed', message }) as Result;
  const job = async (): Promise<Result> => {
    let ready: [Worker, Modules];
    try {
      ready = await Promise.all([loadedWorker(), loadModules(MODULES)]);
    } catch {
      return failed('Part of the app couldn’t be loaded. Check your connection, then try again.');
    }
    const [active, modules] = ready;
    return new Promise<Result>((resolve) => {
      active.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.type === expect) resolve((data as unknown as { result: Result }).result);
      };
      active.onerror = (event) => {
        event.preventDefault();
        active.terminate();
        worker = null;
        resolve(failed('The converter stopped unexpectedly. Try again with a smaller file.'));
      };
      active.postMessage(build(modules));
    });
  };
  const result = queue.then(job);
  queue = result.catch(() => undefined);
  return result;
}
