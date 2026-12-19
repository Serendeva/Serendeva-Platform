import type { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queueInstances: Array<{
  name: string;
  getJob: ReturnType<typeof vi.fn>;
  add: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}> = [];

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation((name: string) => {
    const queue = {
      name,
      getJob: vi.fn(),
      add: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
    };
    queueInstances.push(queue);
    return queue;
  }),
}));

import { QueueService } from '../queue.service';

function makeService(): QueueService {
  return new QueueService({ get: () => 'redis://localhost:6379' } as never);
}

describe('QueueService.removeJob', () => {
  beforeEach(() => {
    queueInstances.length = 0;
  });

  it('removes a waiting job from the named queue', async () => {
    const service = makeService();
    // Force the lazy queue into existence through a harmless enqueue.
    await service.enqueue('avatar', 'avatar:generate', 'seed', 't', 'u', {});
    const remove = vi.fn(async () => undefined);
    queueInstances[0]?.getJob.mockResolvedValue({ remove });

    await service.removeJob('avatar', 'job_1');

    expect(queueInstances[0]?.getJob).toHaveBeenCalledWith('job_1');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the job is already gone', async () => {
    const service = makeService();
    await service.enqueue('avatar', 'avatar:generate', 'seed', 't', 'u', {});
    queueInstances[0]?.getJob.mockResolvedValue(undefined);
    await expect(service.removeJob('avatar', 'job_1')).resolves.toBeUndefined();
  });

  it('swallows a refusal to remove (job is locked by a running worker)', async () => {
    const service = makeService();
    await service.enqueue('avatar', 'avatar:generate', 'seed', 't', 'u', {});
    queueInstances[0]?.getJob.mockResolvedValue({
      remove: vi.fn(async () => {
        throw new Error('Could not remove job job_1 as it is locked');
      }),
    });
    await expect(service.removeJob('avatar', 'job_1')).resolves.toBeUndefined();
  });

  it('warns about unexpected failures but stays quiet about a merely locked job', async () => {
    const service = makeService();
    await service.enqueue('avatar', 'avatar:generate', 'seed', 't', 'u', {});
    const warn = vi
      .spyOn((service as unknown as { logger: Logger }).logger, 'warn')
      .mockImplementation(() => undefined);
    queueInstances[0]?.getJob.mockResolvedValue({
      remove: vi.fn(async () => {
        throw new Error('Could not remove job job_1 as it is locked by another worker');
      }),
    });
    await service.removeJob('avatar', 'job_1');
    expect(warn).not.toHaveBeenCalled();

    queueInstances[0]?.getJob.mockRejectedValue(new Error('connection lost'));
    await service.removeJob('avatar', 'job_2');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('job_2'));
  });

  it('swallows a queue lookup failure (Redis blip) so cleanup never fails a request', async () => {
    const service = makeService();
    await service.enqueue('avatar', 'avatar:generate', 'seed', 't', 'u', {});
    queueInstances[0]?.getJob.mockRejectedValue(new Error('connection lost'));
    await expect(service.removeJob('avatar', 'job_1')).resolves.toBeUndefined();
  });
});

describe('QueueService.syncSchedules', () => {
  beforeEach(() => {
    queueInstances.length = 0;
  });

  const wanted = [
    { id: 'jobs-prune-nightly', jobType: 'jobs:prune' as const, pattern: '0 3 * * *' },
  ];

  async function setup(existing: Array<{ key: string; pattern: string; tz: string } | undefined>) {
    const service = makeService();
    await service.enqueue('platform', 'jobs:prune', 'seed', 't', null, {});
    const queue = queueInstances[0];
    const stub = {
      upsertJobScheduler: vi.fn(async () => undefined),
      removeJobScheduler: vi.fn(async () => true),
      getJobSchedulers: vi.fn(async () => existing),
    };
    Object.assign(queue ?? {}, stub);
    return { service, stub };
  }

  it('registers a missing schedule as UTC cron under its fixed id', async () => {
    const { service, stub } = await setup([]);
    await service.syncSchedules('platform', wanted);
    expect(stub.upsertJobScheduler).toHaveBeenCalledWith(
      'jobs-prune-nightly',
      { pattern: '0 3 * * *', tz: 'UTC' },
      { name: 'jobs:prune', data: {} },
    );
  });

  it('leaves an unchanged schedule alone, so a restart cannot push an overdue run to tomorrow', async () => {
    const { service, stub } = await setup([
      { key: 'jobs-prune-nightly', pattern: '0 3 * * *', tz: 'UTC' },
    ]);
    await service.syncSchedules('platform', wanted);
    expect(stub.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('updates a schedule whose cron pattern changed', async () => {
    const { service, stub } = await setup([
      { key: 'jobs-prune-nightly', pattern: '0 4 * * *', tz: 'UTC' },
    ]);
    await service.syncSchedules('platform', wanted);
    expect(stub.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('removes schedules that are no longer declared, so a renamed or dropped job stops firing', async () => {
    const { service, stub } = await setup([
      { key: 'jobs-prune-nightly', pattern: '0 3 * * *', tz: 'UTC' },
      { key: 'old-job', pattern: '0 1 * * *', tz: 'UTC' },
    ]);
    await service.syncSchedules('platform', wanted);
    expect(stub.removeJobScheduler).toHaveBeenCalledTimes(1);
    expect(stub.removeJobScheduler).toHaveBeenCalledWith('old-job');
  });

  it("passes a schedule's data to the job it creates", async () => {
    const { service, stub } = await setup([]);
    await service.syncSchedules('platform', [
      {
        id: 'jobs-reconcile',
        jobType: 'assets:sweep-orphans' as const,
        pattern: '*/10 * * * *',
        data: { only: 'stale-jobs' },
      },
    ]);
    expect(stub.upsertJobScheduler).toHaveBeenCalledWith(
      'jobs-reconcile',
      { pattern: '*/10 * * * *', tz: 'UTC' },
      { name: 'assets:sweep-orphans', data: { only: 'stale-jobs' } },
    );
  });

  it('updates a schedule whose data changed although its cron pattern did not', async () => {
    const { service, stub } = await setup([
      {
        key: 'jobs-reconcile',
        pattern: '*/10 * * * *',
        tz: 'UTC',
        template: { data: {} },
      } as never,
    ]);
    await service.syncSchedules('platform', [
      {
        id: 'jobs-reconcile',
        jobType: 'assets:sweep-orphans' as const,
        pattern: '*/10 * * * *',
        data: { only: 'stale-jobs' },
      },
    ]);
    expect(stub.upsertJobScheduler).toHaveBeenCalledTimes(1);
  });

  it('copes with a schedule another instance removed while the list was being read (BullMQ yields undefined)', async () => {
    const { service, stub } = await setup([
      undefined,
      { key: 'jobs-prune-nightly', pattern: '0 3 * * *', tz: 'UTC' },
    ]);
    await expect(service.syncSchedules('platform', wanted)).resolves.toBeUndefined();
    expect(stub.upsertJobScheduler).not.toHaveBeenCalled();
  });
});

describe('QueueService.inspectJob', () => {
  beforeEach(() => {
    queueInstances.length = 0;
  });

  async function setup(job: unknown) {
    const service = makeService();
    await service.enqueue('garment', 'garment:process', 'seed', 't', 'u', {});
    queueInstances[0]?.getJob.mockResolvedValue(job);
    return service;
  }

  it('says missing when BullMQ does not have the job', async () => {
    const service = await setup(undefined);
    await expect(service.inspectJob('garment', 'j1')).resolves.toEqual({ state: 'missing' });
  });

  it.each(['waiting', 'delayed', 'prioritized', 'waiting-children', 'active'])(
    'reports a job that is %s as still in flight',
    async (state) => {
      const service = await setup({ getState: async () => state });
      await expect(service.inspectJob('garment', 'j1')).resolves.toEqual({ state: 'in-flight' });
    },
  );

  it('hands back the return value of a completed job', async () => {
    const service = await setup({ getState: async () => 'completed', returnvalue: { ok: 1 } });
    await expect(service.inspectJob('garment', 'j1')).resolves.toEqual({
      state: 'completed',
      returnvalue: { ok: 1 },
    });
  });

  it('hands back the reason and name of a failed job', async () => {
    const service = await setup({
      getState: async () => 'failed',
      failedReason: 'boom',
      name: 'garment:process',
      processedOn: 7,
    });
    await expect(service.inspectJob('garment', 'j1')).resolves.toEqual({
      state: 'failed',
      failedReason: 'boom',
      name: 'garment:process',
      processedOn: 7,
    });
  });

  it('treats a state it does not recognise as in flight, never as lost on a guess', async () => {
    const service = await setup({ getState: async () => 'unknown' });
    await expect(service.inspectJob('garment', 'j1')).resolves.toEqual({ state: 'in-flight' });
  });
});
