import type { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import type { PlatformJobHandler } from '../platform-job-handler.interface';
import { PlatformWorker } from '../platform-worker.service';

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
