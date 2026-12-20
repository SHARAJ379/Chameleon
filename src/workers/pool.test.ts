import { describe, expect, test, vi } from 'vitest';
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
});
