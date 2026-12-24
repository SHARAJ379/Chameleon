import { unzipSync } from 'fflate';
import assetsUrl from 'virtual:pdf-assets';
import type { PdfAssets } from '@/engine/pdf/render.ts';
import { pdfLimitsFor, type PdfJob, type PdfResult } from '@/engine/pdf/types.ts';
import type { ModuleName } from '@/engine/image/wasm.ts';
import { PATIENCE, startWorker, watch } from '@/workers/patience.ts';
import type { PdfRequest, PdfResponse } from '@/workers/pdf-protocol.ts';
import { LIMITS } from '../converter/store.ts';
import { loadModules } from '../converter/wasm-files.ts';
import { download } from '../download.ts';

const nav = navigator as Navigator & { deviceMemory?: number };
export const PDF_LIMITS = pdfLimitsFor(nav.deviceMemory);

/** Everything a PDF job might need, loaded before the first one so that none needs a request. */
const MODULES: readonly ModuleName[] = [
  'jpgDecode',
  'jpgEncode',
  'png',
  'oxipng',
  'webpDecode',
  'avifDecode',
  'heicDecode',
  'resize',
];

let assets: Promise<PdfAssets> | null = null;

function loadAssets(): Promise<PdfAssets> {
  assets ??= download(assetsUrl).then((bytes) => {
    const files = unzipSync(new Uint8Array(bytes));
    return new Map(Object.entries(files).map(([name, file]) => [name, file.slice().buffer]));
  });
  assets.catch(() => {
    assets = null;
  });
  return assets;
}

/*
 * Workers are kept and reused, so that their script isn't requested again while working. Two are
 * ready from the start, because page previews can still be drawing when the work is begun.
 */
const idle: Worker[] = [];
const KEPT = 2;

function createWorker(): Worker {
  return new Worker(new URL('../../workers/pdf.worker.ts', import.meta.url), { type: 'module' });
}

const loadedWorker = () =>
  startWorker(createWorker, (data) => (data as PdfResponse).type === 'loaded');

let warming: Promise<void> | null = null;

function warm(): Promise<void> {
  warming ??= Promise.all(Array.from({ length: KEPT }, loadedWorker)).then((workers) => {
    idle.push(...workers);
  });
  warming.catch(() => {
    warming = null;
  });
  return warming;
}

export async function preparePdf(): Promise<void> {
  await Promise.all([warm(), loadModules(MODULES), loadAssets()]);
}

/** Only looking, so a long silence means that something is wrong sooner. In seconds. */
const QUICK = new Set<PdfJob['kind']>(['info', 'inspect', 'thumbnails']);
const QUICK_WORK = 150;

export interface PdfTask {
  result: Promise<PdfResult | null>;
  /** Stops the work. The result is then null. */
  cancel: () => void;
}

export function runPdf(
  job: PdfJob,
  on: {
    progress?: (fraction: number) => void;
    thumbnail?: (page: number, blob: Blob) => void;
  } = {},
): PdfTask {
  let cancel = (): void => undefined;
  const result = new Promise<PdfResult | null>((resolve) => {
    let cancelled = false;
    cancel = () => {
      cancelled = true;
      resolve(null);
    };
    const failed = (message: string) => {
      resolve({ ok: false, code: 'crashed', message });
    };
    Promise.all([loadModules(MODULES), loadAssets(), warm()]).then(
      ([modules, loaded]) => {
        const request: PdfRequest = {
          job,
          modules,
          assets: loaded,
          limits: { pdf: PDF_LIMITS, image: LIMITS },
        };
        const work = QUICK.has(job.kind) ? QUICK_WORK : PATIENCE.work;

        const send = (isFirst: boolean) => {
          if (cancelled) return;
          const kept = idle.pop();
          const worker = kept ?? createWorker();
          const letGo = () => {
            silence.stop();
            worker.onmessage = null;
            worker.onerror = null;
          };
          const keep = () => {
            letGo();
            if (idle.length < KEPT) idle.push(worker);
            else worker.terminate();
          };
          // A job can't be interrupted, so cancelling replaces the worker.
          const discard = () => {
            letGo();
            worker.terminate();
            // It may not load, such as when the page is being left. The next job then starts its own.
            loadedWorker().then(
              (next) => idle.push(next),
              () => undefined,
            );
          };
          let isReceived = false;
          // A new worker loads its script first.
          const receipt = kept === undefined ? PATIENCE.giveUp / 2 : PATIENCE.receipt;
          const silence = watch(receipt, () => {
            discard();
            // One that never got the job is replaced, and the next is given it once.
            if (isFirst && !isReceived) send(false);
            else failed('The PDF tool isn’t answering. Try again, or try a smaller file.');
          });
          cancel = () => {
            cancelled = true;
            discard();
            cancel = () => undefined;
            resolve(null);
          };
          // pdf.js sends messages of its own on the same channel, which are ignored.
          worker.onmessage = ({ data }: MessageEvent<PdfResponse>) => {
            switch (data.type) {
              case 'received':
                isReceived = true;
                silence.heard(work);
                break;
              case 'progress':
                silence.heard();
                on.progress?.(data.fraction);
                break;
              case 'thumbnail':
                silence.heard();
                on.thumbnail?.(data.page, data.blob);
                break;
              case 'done':
                cancel = () => undefined;
                keep();
                resolve(data.result);
            }
          };
          worker.onerror = (event) => {
            event.preventDefault();
            discard();
            failed('The PDF tool stopped unexpectedly. Try again, or try a smaller file.');
          };
          worker.postMessage(request);
        };
        send(true);
      },
      () => {
        failed('Part of the app couldn’t be loaded. Check your connection, then try again.');
      },
    );
  });
  return {
    result,
    cancel: () => {
      cancel();
    },
  };
}
