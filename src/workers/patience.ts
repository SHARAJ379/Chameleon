/** How long to wait for a worker, in seconds. Meant for slow phones: a working one is far quicker. */
export const PATIENCE = {
  /** For its script to load, before a second worker is started beside it. */
  start: 20,
  /** For the second one too, before giving up. */
  giveUp: 90,
  /** For an idle worker to say that it has got a job. */
  receipt: 20,
  /** For a sign of life during long work. Many big files take minutes for one step. */
  work: 600,
};

export interface Watch {
  /** Something was heard, so the wait starts over, for as long as before or as given. */
  heard: (seconds?: number) => void;
  stop: () => void;
}

/**
 * Calls back after a silence. Counts ticks rather than reading the clock, so that the time a phone
 * was asleep or the tab was frozen, when no worker could answer either, isn't held against it.
 */
export function watch(seconds: number, onSilence: () => void): Watch {
  let limit = seconds;
  let left = seconds;
  const timer = setInterval(() => {
    left--;
    if (left > 0) return;
    clearInterval(timer);
    onSilence();
  }, 1000);
  return {
    heard: (next = limit) => {
      limit = next;
      left = next;
    },
    stop: () => {
      clearInterval(timer);
    },
  };
}

type Startable = Pick<Worker, 'onmessage' | 'onerror' | 'terminate'>;

/**
 * Resolves with a worker that has loaded. If the first one fails, or is slow, a second one is
 * started, and whichever is ready first is used. A slow connection so never has to start over.
 */
export function startWorker<W extends Startable>(
  create: () => W,
  isReady: (data: unknown) => boolean,
): Promise<W> {
  return new Promise((resolve, reject) => {
    const started: W[] = [];
    let failures = 0;
    const finish = (chosen: W | null) => {
      hurry.stop();
      limit.stop();
      for (const worker of started) {
        worker.onmessage = null;
        worker.onerror = null;
        if (worker !== chosen) worker.terminate();
      }
      if (chosen === null) reject(new Error('The worker did not load'));
      else resolve(chosen);
    };
    const start = () => {
      const worker = create();
      started.push(worker);
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (isReady(data)) finish(worker);
      };
      worker.onerror = () => {
        failures++;
        if (started.length === 1) start();
        else if (failures === started.length) finish(null);
      };
    };
    const hurry = watch(PATIENCE.start, () => {
      if (started.length === 1) start();
    });
    const limit = watch(PATIENCE.giveUp, () => {
      finish(null);
    });
    start();
  });
}
