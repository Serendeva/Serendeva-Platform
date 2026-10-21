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

describe('QueueService.upsertSchedule', () => {
  beforeEach(() => {
    queueInstances.length = 0;
  });

  it('registers a UTC cron schedule under a fixed id, so repeated registration never duplicates it', async () => {
    const upsertJobScheduler = vi.fn(async () => undefined);
    const service = makeService();
    await service.enqueue('platform', 'jobs:prune', 'seed', 't', null, {});
    Object.assign(queueInstances[0] ?? {}, { upsertJobScheduler });

    await service.upsertSchedule('platform', 'jobs-prune-nightly', 'jobs:prune', '0 3 * * *');

    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'jobs-prune-nightly',
      { pattern: '0 3 * * *', tz: 'UTC' },
      { name: 'jobs:prune', data: {} },
    );
  });
});
