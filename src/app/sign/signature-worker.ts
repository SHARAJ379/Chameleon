import { PATIENCE, watch } from '@/workers/patience.ts';
import type {
  SignatureMessage,
  SignatureReply,
  SignatureRequest,
} from '@/workers/signature.worker.ts';

/** Seconds for the work itself, which takes well under one on most devices. */
const WORK = 60;

/*
 * One worker, started when the signature tools open and kept, so that its script is never
 * requested in the middle of someone's work.
 */
let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();

function startedWorker(): Worker {
  worker ??= new Worker(new URL('../../workers/signature.worker.ts', import.meta.url), {
    type: 'module',
  });
  return worker;
}

export function prepareSignature(): void {
  startedWorker();
}

/** Null if the worker never answered. */
function once(request: SignatureRequest): Promise<SignatureReply | null> {
  const current = startedWorker();
  return new Promise((resolve) => {
    const finish = (reply: SignatureReply | null, isBroken: boolean) => {
      silence.stop();
      current.onmessage = null;
      current.onerror = null;
      // A worker that failed is replaced, so the next try starts clean.
      if (isBroken) {
        current.terminate();
        worker = null;
      }
      resolve(reply);
    };
    const silence = watch(PATIENCE.receipt, () => {
      finish(null, true);
    });
    current.onmessage = ({ data }: MessageEvent<SignatureMessage>) => {
      if ('received' in data) silence.heard(WORK);
      else finish(data, false);
    };
    current.onerror = (event) => {
      event.preventDefault();
      finish(
        { ok: false, again: true, message: 'The signature tool stopped unexpectedly. Try again.' },
        true,
      );
    };
    current.postMessage(request);
  });
}

/** One job at a time, so each reply belongs to the job that is waiting. */
export function askSignature(request: SignatureRequest): Promise<SignatureReply> {
  const next = queue.then(
    async () =>
      (await once(request)) ??
      // The second one gets a new worker.
      (await once(request)) ?? {
        ok: false as const,
        again: true,
        message: 'The signature tool isn’t answering. Try again.',
      },
  );
  queue = next.catch(() => undefined);
  return next;
}
