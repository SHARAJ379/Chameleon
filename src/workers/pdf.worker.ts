import { runPdfJob } from '@/engine/pdf/run.ts';
import type { PdfRequest, PdfResponse } from './pdf-protocol.ts';

const reply = (response: PdfResponse) => {
  self.postMessage(response);
};

self.addEventListener('message', ({ data }: MessageEvent<PdfRequest | { job?: undefined }>) => {
  // pdf.js shares this channel.
  if (data.job === undefined) return;
  reply({ type: 'received' });
  void runPdfJob(data.job, {
    modules: data.modules,
    assets: data.assets,
    limits: data.limits,
    onProgress: (fraction) => {
      reply({ type: 'progress', fraction });
    },
    onThumbnail: (page, blob) => {
      reply({ type: 'thumbnail', page, blob });
    },
  }).then(
    (result) => {
      reply({ type: 'done', result });
    },
    (error: unknown) => {
      // Reaches the other side as an `error` event, which reports it.
      setTimeout(() => {
        throw error;
      });
    },
  );
});

reply({ type: 'loaded' });
