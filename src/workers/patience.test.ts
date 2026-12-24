import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PATIENCE, startWorker, watch } from './patience.ts';

class FakeWorker {
  onmessage: Worker['onmessage'] = null;
  onerror: Worker['onerror'] = null;
  terminate = vi.fn();
  ready(): void {
    this.onmessage?.call(this as unknown as Worker, { data: 'ready' } as MessageEvent);
  }
  fail(): void {
    this.onerror?.call(this as unknown as Worker, {} as ErrorEvent);
  }
}

function starting() {
  const workers: FakeWorker[] = [];
  const done = startWorker(
    () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    (data) => data === 'ready',
  );
  // Looked at later in each test.
  done.catch(() => undefined);
  return { workers, done };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('waiting for a worker', () => {
  test('a silence is noticed, and anything heard starts the wait over', () => {
    const onSilence = vi.fn();
    const silence = watch(10, onSilence);
    vi.advanceTimersByTime(9000);
    silence.heard();
    vi.advanceTimersByTime(9000);
    expect(onSilence).not.toHaveBeenCalled();
    silence.heard(30);
    vi.advanceTimersByTime(29_000);
    expect(onSilence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onSilence).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect(onSilence).toHaveBeenCalledOnce();
  });

  test('time that the device slept doesn’t count', () => {
    const onSilence = vi.fn();
    watch(10, onSilence);
    vi.advanceTimersByTime(2000);
    vi.setSystemTime(Date.now() + 3_600_000);
    vi.advanceTimersByTime(2000);
    expect(onSilence).not.toHaveBeenCalled();
  });

  test('a slow worker gets company, and the first one ready is used', async () => {
    const { workers, done } = starting();
    vi.advanceTimersByTime(PATIENCE.start * 1000);
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    workers[0]?.ready();
    expect(await done).toBe(workers[0]);
    expect(workers[1]?.terminate).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a worker that fails to load is replaced once, and then it is over', async () => {
    const { workers, done } = starting();
    workers[0]?.fail();
    expect(workers).toHaveLength(2);
    workers[1]?.fail();
    await expect(done).rejects.toThrow('did not load');
    expect(workers).toHaveLength(2);
  });

  test('two workers that never load end the wait', async () => {
    const { workers, done } = starting();
    vi.advanceTimersByTime(PATIENCE.giveUp * 1000);
    await expect(done).rejects.toThrow('did not load');
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalled();
  });
});
