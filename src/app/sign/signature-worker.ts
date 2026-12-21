import type { SignatureReply, SignatureRequest } from '@/workers/signature.worker.ts';

/** One short job at a time, in a worker that is made when it is first needed and then dropped. */
export function askSignature(request: SignatureRequest): Promise<SignatureReply> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../../workers/signature.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = (reply: SignatureReply) => {
      worker.terminate();
      resolve(reply);
    };
    worker.onmessage = ({ data }: MessageEvent<SignatureReply>) => {
      finish(data);
    };
    worker.onerror = () => {
      finish({ ok: false, message: 'The signature tool stopped unexpectedly. Try again.' });
    };
    worker.postMessage(request);
  });
}
