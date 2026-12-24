import { zipSync, type Zippable } from 'fflate';
import { createImageConverter } from '@/engine/image/convert.ts';
import { Codecs } from '@/engine/image/codecs.ts';
import { checkFile, makePicture, openForCrop } from '@/engine/preset/make.ts';
import { makeSheet } from '@/engine/preset/sheet.ts';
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
  if (request.type !== 'prepare') reply({ type: 'received' });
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
    case 'preset-open': {
      const codecs = new Codecs(request.modules);
      reply({ type: 'opened', result: await openForCrop(codecs, request.limits, request.input) });
      return;
    }
    case 'preset-make': {
      const { modules, limits, input, preset, choice } = request;
      const codecs = new Codecs(modules);
      reply({ type: 'made', result: await makePicture(codecs, limits, input, preset, choice) });
      return;
    }
    case 'preset-check': {
      const { modules, preset, file, name } = request;
      reply({ type: 'made', result: await checkFile(new Codecs(modules), preset, file, name) });
      return;
    }
    case 'sheet': {
      const { modules, limits, input, crop, layout } = request;
      const codecs = new Codecs(modules);
      reply({ type: 'made', result: await makeSheet(codecs, limits, input, crop, layout) });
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
