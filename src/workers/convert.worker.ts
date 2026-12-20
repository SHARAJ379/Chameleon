import { zipSync, type Zippable } from 'fflate';
import { createImageConverter } from '@/engine/image/convert.ts';
import type { Request, Response } from './protocol.ts';

const reply = (response: Response) => {
  self.postMessage(response);
};

self.addEventListener('message', ({ data }: MessageEvent<Request>) => {
  // An unexpected error becomes an `error` event on the pool's side, which reports it.
  void handle(data).catch((error: unknown) => {
    setTimeout(() => {
      throw error;
    });
  });
});

async function handle(request: Request): Promise<void> {
  switch (request.type) {
    case 'prepare':
      reply({ type: 'ready' });
      return;
    case 'convert': {
      const convert = createImageConverter(request.modules, request.limits);
      const result = await convert(request.input, request.options, (progress) => {
        reply({ type: 'progress', progress });
      });
      reply({ type: 'done', result });
      return;
    }
    case 'zip': {
      const entries: Zippable = {};
      for (const { name, blob } of request.files) {
        entries[name] = new Uint8Array(await blob.arrayBuffer());
      }
      // Level 0 only stores. Images are compressed already.
      const zipped = zipSync(entries, { level: 0 });
      reply({
        type: 'zipped',
        blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
      });
    }
  }
}
