import type { ConversionError, Progress, Result } from '@/engine/types.ts';
import { PATIENCE, watch, type Watch } from './patience.ts';
import type { Request, Response } from './protocol.ts';

type ConvertRequest = Extract<Request, { type: 'convert' }>;

export interface Job {
  request: ConvertRequest;
  onStart: () => void;
  onProgress: (progress: Progress) => void;
  /** Gets null if the job was cancelled. */
  onDone: (result: Result | ConversionError | null) => void;
}

/** What the pool needs from a Worker, so that tests can stand in for it. */
export interface WorkerLike {
  postMessage: (request: Request) => void;
  terminate: () => void;
  onmessage: ((event: MessageEvent<Response>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

interface Slot {
  worker: WorkerLike;
  id: string | null;
  job: Job | null;
  /** Notices when the worker with a job has gone quiet. */
  silence: Watch | null;
  /** Calls waiting to hear that this worker has loaded what it was asked to. */
  waiting: (() => void)[];
}

export class Pool {
  readonly #create: () => WorkerLike;
  readonly #slots: Slot[];
  readonly #queue: { id: string; job: Job }[] = [];

  constructor(size: number, create: () => WorkerLike) {
    this.#create = create;
    this.#slots = Array.from({ length: size }, () => {
      const slot: Slot = { worker: create(), id: null, job: null, silence: null, waiting: [] };
      this.#listen(slot);
      return slot;
    });
  }

  /** Resolves once every idle worker has loaded its code. */
  async prepare(): Promise<void> {
    await Promise.all(
      this.#slots
        .filter((slot) => slot.job === null)
        .map(async (slot) => {
          if (await this.#isReady(slot)) return;
          // One that doesn't load is replaced once. After that, the job finds out.
          if (slot.job === null) this.#release(slot, true);
          await this.#isReady(slot);
        }),
    );
  }

  #isReady(slot: Slot): Promise<boolean> {
    return new Promise((resolve) => {
      const silence = watch(PATIENCE.giveUp / 2, () => {
        resolve(false);
      });
      slot.waiting.push(() => {
        silence.stop();
        resolve(true);
      });
      slot.worker.postMessage({ type: 'prepare' });
    });
  }

  run(id: string, job: Job): void {
    this.#queue.push({ id, job });
    this.#fill();
  }

  cancel(id: string): void {
    const queued = this.#queue.findIndex((entry) => entry.id === id);
    if (queued >= 0) {
      this.#queue.splice(queued, 1)[0]?.job.onDone(null);
      return;
    }
    const slot = this.#slots.find((candidate) => candidate.id === id);
    if (slot === undefined) return;
    // A codec can't be interrupted, so the whole worker goes.
    const job = this.#release(slot, true);
    job?.onDone(null);
    this.#fill();
  }

  /** Runs a one-off task in a worker of its own. */
  async zip(files: { name: string; blob: Blob }[]): Promise<Blob> {
    const worker = this.#create();
    try {
      const response = await this.#ask(worker, { type: 'zip', files });
      if (response.type !== 'zipped') throw new Error(`Unexpected reply: ${response.type}`);
      return response.blob;
    } finally {
      worker.terminate();
    }
  }

  #ask(worker: WorkerLike, request: Request): Promise<Response> {
    return new Promise((resolve, reject) => {
      const silence = watch(PATIENCE.receipt, () => {
        reject(new Error('The worker didn’t answer'));
      });
      worker.onmessage = ({ data }) => {
        if (data.type === 'received') {
          silence.heard(PATIENCE.work);
          return;
        }
        silence.stop();
        resolve(data);
      };
      worker.onerror = (event) => {
        silence.stop();
        reject(new Error(event.message));
      };
      worker.postMessage(request);
    });
  }

  #fill(): void {
    for (const slot of this.#slots) {
      if (slot.job !== null) continue;
      const next = this.#queue.shift();
      if (next === undefined) return;
      this.#start(slot, next.id, next.job);
    }
  }

  #start(slot: Slot, id: string, job: Job): void {
    slot.id = id;
    slot.job = job;
    job.onStart();
    this.#send(slot, job, true);
  }

  /** A worker that never says it got the job is replaced, and the new one is given it once. */
  #send(slot: Slot, job: Job, isFirst: boolean): void {
    slot.silence = watch(PATIENCE.receipt, () => {
      if (!isFirst) {
        this.#fail(slot, 'The converter isn’t answering. Try again, or try a smaller picture.');
        return;
      }
      const { id } = slot;
      this.#release(slot, true);
      slot.id = id;
      slot.job = job;
      this.#send(slot, job, false);
    });
    slot.worker.postMessage(job.request);
  }

  #fail(slot: Slot, message: string): void {
    const job = this.#release(slot, true);
    job?.onDone({ ok: false, code: 'crashed', message });
    this.#fill();
  }

  /** One listener for the worker's whole life, so that no message is ever missed. */
  #listen(slot: Slot): void {
    slot.worker.onmessage = ({ data }) => {
      if (data.type === 'received') {
        slot.silence?.stop();
        slot.silence = watch(PATIENCE.work, () => {
          this.#fail(slot, 'The converter isn’t answering. Try again, or try a smaller picture.');
        });
      }
      if (data.type === 'ready') slot.waiting.shift()?.();
      if (data.type === 'progress') {
        slot.silence?.heard();
        slot.job?.onProgress(data.progress);
      }
      if (data.type !== 'done') return;
      // A worker that ran out of memory may stay broken, so it is replaced.
      const broken = !data.result.ok && data.result.code === 'out-of-memory';
      const job = this.#release(slot, broken);
      job?.onDone(data.result);
      this.#fill();
    };
    slot.worker.onerror = (event) => {
      event.preventDefault();
      this.#fail(slot, 'The converter stopped unexpectedly. Try again, or try a smaller picture.');
    };
  }

  #release(slot: Slot, replace: boolean): Job | null {
    const { job } = slot;
    slot.silence?.stop();
    slot.silence = null;
    slot.job = null;
    slot.id = null;
    if (replace) {
      slot.worker.onmessage = null;
      slot.worker.onerror = null;
      slot.worker.terminate();
      // Whoever was waiting for the old worker isn't left hanging.
      for (const resolve of slot.waiting.splice(0)) resolve();
      slot.worker = this.#create();
      this.#listen(slot);
    }
    return job;
  }
}
