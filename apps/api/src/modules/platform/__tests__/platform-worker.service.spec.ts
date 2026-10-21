import type { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const workerInstances: Array<{ close: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn> }> =
  [];
vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Worker: vi.fn().mockImplementation(() => {
    const worker = { close: vi.fn(async () => undefined), on: vi.fn() };
    workerInstances.push(worker);
    return worker;
  }),
}));

import type { PlatformJobHandler } from '../platform-job-handler.interface';
import { PlatformWorker, WORKER_CLOSE_TIMEOUT_MS } from '../platform-worker.service';

const config = (workerEnabled: boolean): ConfigService =>
  ({
    get: (key: string) => (key === 'platform.workerEnabled' ? workerEnabled : undefined),
  }) as never;

const handler = (jobType: PlatformJobHandler['jobType'], result: unknown): PlatformJobHandler => ({
  jobType,
  handle: vi.fn(async () => result),
});

const job = (name: string): Job => ({ name, id: 'j1', data: {} }) as unknown as Job;

describe('PlatformWorker.dispatch', () => {
  it('runs the handler registered for the job name and returns its result', async () => {
    const prune = handler('jobs:prune', { processingJobs: 3 });
    const sweep = handler('assets:sweep-orphans', 'no');
    const worker = new PlatformWorker(config(true), [sweep, prune]);

    await expect(worker.dispatch(job('jobs:prune'))).resolves.toEqual({ processingJobs: 3 });
    expect(prune.handle).toHaveBeenCalledTimes(1);
    expect(sweep.handle).not.toHaveBeenCalled();
  });

  it('fails an unknown job type without retries (a retry cannot make a handler appear)', async () => {
    const worker = new PlatformWorker(config(true), [handler('jobs:prune', null)]);
    await expect(worker.dispatch(job('user:purge'))).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('refuses two handlers for one job type at construction', () => {
    expect(
      () => new PlatformWorker(config(true), [handler('jobs:prune', 1), handler('jobs:prune', 2)]),
    ).toThrow(/jobs:prune/);
  });
});

describe('PlatformWorker lifecycle', () => {
  beforeEach(() => {
    workerInstances.length = 0;
  });

  it('gives up waiting for a close that never finishes (Redis gone), so shutdown cannot hang', async () => {
    vi.useFakeTimers();
    try {
      workerInstances.length = 0;
      const worker = new PlatformWorker(config(true), [handler('jobs:prune', null)]);
      worker.onModuleInit();
      workerInstances[0]?.close.mockReturnValue(new Promise<void>(() => undefined));

      const closing = worker.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(WORKER_CLOSE_TIMEOUT_MS + 1);
      await expect(closing).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops taking jobs and drains the running one before the database and queue connections are torn down', async () => {
    const worker = new PlatformWorker(config(true), [handler('jobs:prune', null)]);
    worker.onModuleInit();
    expect(workerInstances).toHaveLength(1);

    // Nest destroys global modules (Prisma, queues) after the feature modules' onModuleDestroy hooks
    // but before onApplicationShutdown, so closing in the latter lets a job run on a closed database.
    await worker.onModuleDestroy();
    expect(workerInstances[0]?.close).toHaveBeenCalledTimes(1);
    expect('onApplicationShutdown' in worker).toBe(false);
  });

  it('starts no worker when switched off', () => {
    workerInstances.length = 0;
    new PlatformWorker(config(false), [handler('jobs:prune', null)]).onModuleInit();
    expect(workerInstances).toHaveLength(0);
  });
});
