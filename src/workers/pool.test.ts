import { afterEach, describe, expect, test, vi } from 'vitest';
import { PATIENCE } from './patience.ts';
import { Pool, type Job, type WorkerLike } from './pool.ts';
import type { Request, Response } from './protocol.ts';

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  readonly requests: Request[] = [];
  terminated = false;

  postMessage(request: Request): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  send(response: Response): void {
    this.onmessage?.({ data: response } as MessageEvent<Response>);
  }
}

function setup(size: number) {
  const workers: FakeWorker[] = [];
  const pool = new Pool(size, () => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { pool, workers };
}

function job(): Job {
  return {
    request: {} as Job['request'],
    onStart: vi.fn(),
    onProgress: vi.fn(),
    onDone: vi.fn(),
  };
}

const failed: Response = { type: 'done', result: { ok: false, code: 'corrupt', message: '' } };

describe('the worker pool', () => {
  test('runs no more jobs at once than it has workers, then picks up the next', () => {
    const { pool, workers } = setup(2);
    const jobs = [job(), job(), job()];
    jobs.forEach((each, i) => {
      pool.run(String(i), each);
    });
    expect(jobs.map((each) => vi.mocked(each.onStart).mock.calls.length)).toEqual([1, 1, 0]);

    workers[0]?.send(failed);
    expect(jobs[0]?.onDone).toHaveBeenCalledOnce();
    expect(jobs[2]?.onStart).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
  });

  test('cancels a waiting job without touching the workers', () => {
    const { pool, workers } = setup(1);
    const [running, waiting] = [job(), job()];
    pool.run('a', running);
    pool.run('b', waiting);
    pool.cancel('b');
    expect(waiting.onDone).toHaveBeenCalledWith(null);
    expect(workers[0]?.terminated).toBe(false);
  });

  test('cancels a running job by replacing its worker, and carries on', () => {
    const { pool, workers } = setup(1);
    const [running, waiting] = [job(), job()];
    pool.run('a', running);
    pool.run('b', waiting);
    pool.cancel('a');
    expect(running.onDone).toHaveBeenCalledWith(null);
    expect(workers[0]?.terminated).toBe(true);
    expect(workers[1]?.requests).toHaveLength(1);
    expect(waiting.onStart).toHaveBeenCalledOnce();
  });

  test('finishes preparing even if a job takes the worker meanwhile, or it is replaced', async () => {
    const { pool, workers } = setup(1);
    const first = pool.prepare();
    const second = pool.prepare();
    pool.run('a', job());
    workers[0]?.send({ type: 'ready' });
    await first;
    pool.cancel('a');
    await second;
  });

  test('reports a crash and replaces the worker', () => {
    const { pool, workers } = setup(1);
    const crashing = job();
    pool.run('a', crashing);
    workers[0]?.onerror?.({ message: 'boom', preventDefault: () => undefined } as ErrorEvent);
    expect(crashing.onDone).toHaveBeenCalledWith(expect.objectContaining({ code: 'crashed' }));
    expect(workers[0]?.terminated).toBe(true);
  });

  describe('when a worker goes quiet', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    test('one that never loads is replaced, and preparing always ends', async () => {
      vi.useFakeTimers();
      const { pool, workers } = setup(1);
      const prepared = pool.prepare();
      await vi.advanceTimersByTimeAsync(PATIENCE.giveUp * 1000);
      await prepared;
      expect(workers[0]?.terminated).toBe(true);
      expect(workers).toHaveLength(2);
    });

    test('a job that is never received goes to a new worker, once', () => {
      vi.useFakeTimers();
      const { pool, workers } = setup(1);
      const [lost, next] = [job(), job()];
      pool.run('a', lost);
      pool.run('b', next);
      vi.advanceTimersByTime(PATIENCE.receipt * 1000);
      expect(workers[0]?.terminated).toBe(true);
      expect(workers[1]?.requests).toHaveLength(1);
      expect(lost.onStart).toHaveBeenCalledOnce();
      expect(lost.onDone).not.toHaveBeenCalled();
      vi.advanceTimersByTime(PATIENCE.receipt * 1000);
      expect(lost.onDone).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ code: 'crashed' }),
      );
      expect(next.onStart).toHaveBeenCalledOnce();
    });

    test('long work is left alone for as long as there are signs of life', () => {
      vi.useFakeTimers();
      const { pool, workers } = setup(1);
      const slow = job();
      pool.run('a', slow);
      workers[0]?.send({ type: 'received' });
      vi.advanceTimersByTime((PATIENCE.work - 1) * 1000);
      workers[0]?.send({ type: 'progress', progress: { stage: 'opening' } });
      vi.advanceTimersByTime((PATIENCE.work - 1) * 1000);
      expect(slow.onDone).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(slow.onDone).toHaveBeenCalledWith(expect.objectContaining({ code: 'crashed' }));
    });
  });
});
