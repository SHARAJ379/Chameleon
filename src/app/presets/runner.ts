import type { MakeResult, OpenResult } from '@/engine/preset/types.ts';
import type { ModuleName, Modules } from '@/engine/image/wasm.ts';
import { PATIENCE, startWorker, watch } from '@/workers/patience.ts';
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
  if (worker === null) {
    const next = startWorker(
      () => {
        const made = new Worker(new URL('../../workers/convert.worker.ts', import.meta.url), {
          type: 'module',
        });
        made.postMessage({ type: 'prepare' } satisfies Request);
        return made;
      },
      (data) => (data as Response).type === 'ready',
    );
    worker = next;
    next.catch(() => {
      if (worker === next) worker = null;
    });
  }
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

/**
 * Seconds a job may take once the worker has it. A 12-megapixel photo takes a slow phone about 10
 * seconds to open, and making a file can mean encoding it a dozen times.
 */
const WORK: Record<keyof Replies, number> = { opened: 60, made: 150 };
/** More for big files, which hold more pixels. */
const PER_MEGABYTE = 3;

const failed = (message: string) => ({ ok: false, code: 'crashed', message }) as const;

export function ask<Type extends keyof Replies>(
  expect: Type,
  build: (modules: Modules) => Request,
): Promise<Replies[Type]> {
  type Result = Replies[Type];

  /** Null if the worker never answered. It is gone then. */
  const send = (active: Worker, request: Request) =>
    new Promise<Result | null>((resolve) => {
      const file = 'input' in request ? request.input : 'file' in request ? request.file : null;
      const finish = (result: Result | null, isBroken: boolean) => {
        silence.stop();
        active.onmessage = null;
        active.onerror = null;
        if (isBroken) {
          active.terminate();
          worker = null;
        }
        resolve(result);
      };
      const silence = watch(PATIENCE.receipt, () => {
        finish(null, true);
      });
      active.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.type === 'received') {
          silence.heard(WORK[expect] + PER_MEGABYTE * ((file?.size ?? 0) / 1e6));
        } else if (data.type === expect) {
          finish((data as unknown as { result: Result }).result, false);
        }
      };
      active.onerror = (event) => {
        event.preventDefault();
        const message = 'The converter stopped unexpectedly. Try again, or try a smaller file.';
        finish(failed(message), true);
      };
      active.postMessage(request);
    });

  const job = async (): Promise<Result> => {
    // A worker that doesn't answer is replaced, and the job is given to the new one once.
    for (let tries = 0; tries < 2; tries++) {
      let ready: [Worker, Modules];
      try {
        ready = await Promise.all([loadedWorker(), loadModules(MODULES)]);
      } catch {
        return failed('Part of the app couldn’t be loaded. Check your connection, then try again.');
      }
      const result = await send(ready[0], build(ready[1]));
      if (result !== null) return result;
    }
    return failed('The converter isn’t answering. Try again, or try a smaller file.');
  };
  const result = queue.then(job);
  queue = result.catch(() => undefined);
  return result;
}
