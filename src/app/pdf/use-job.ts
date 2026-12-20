import { useEffect, useRef, useState } from 'react';
import type { PdfJob, PdfResult } from '@/engine/pdf/types.ts';
import { startRun } from '../activity.ts';
import { runPdf } from './runner.ts';

/** One piece of work at a time, with progress, cancel and a result. */
export function useJob() {
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<PdfResult | null>(null);
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  return {
    progress,
    result,
    busy: progress !== null,
    start: async (job: PdfJob) => {
      cancel.current?.();
      setResult(null);
      setProgress(0);
      const endRun = startRun();
      const task = runPdf(job, { progress: setProgress });
      cancel.current = task.cancel;
      const next = await task.result;
      endRun();
      if (cancel.current !== task.cancel) return;
      cancel.current = null;
      setProgress(null);
      setResult(next);
    },
    cancel: () => {
      cancel.current?.();
    },
    /** A changed setting or file makes the old result out of date. */
    reset: () => {
      cancel.current?.();
      setResult(null);
    },
  };
}

export type Job = ReturnType<typeof useJob>;
