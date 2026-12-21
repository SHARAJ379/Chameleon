import type { SignatureReply, SignatureRequest } from '@/workers/signature.worker.ts';

/*
 * One worker, started when the signature tools open and kept, so that its script is never
 * requested in the middle of someone's work.
 */
let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();

export function prepareSignature(): void {
  worker ??= new Worker(new URL('../../workers/signature.worker.ts', import.meta.url), {
    type: 'module',
  });
}

function once(request: SignatureRequest): Promise<SignatureReply> {
  prepareSignature();
  const current = worker;
  return new Promise((resolve) => {
    if (current === null) return;
    const finish = (reply: SignatureReply) => {
      current.onmessage = null;
      current.onerror = null;
      resolve(reply);
    };
    current.onmessage = ({ data }: MessageEvent<SignatureReply>) => {
      finish(data);
    };
    current.onerror = (event) => {
      event.preventDefault();
      // A worker that failed is replaced, so the next try starts clean.
      current.terminate();
      worker = null;
      finish({ ok: false, message: 'The signature tool stopped unexpectedly. Try again.' });
    };
    current.postMessage(request);
  });
}

/** One job at a time, so each reply belongs to the job that is waiting. */
export function askSignature(request: SignatureRequest): Promise<SignatureReply> {
  const next = queue.then(() => once(request));
  queue = next.catch(() => undefined);
  return next;
}
