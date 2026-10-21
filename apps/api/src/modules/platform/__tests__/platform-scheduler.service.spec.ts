import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { QueueService } from '../../../infrastructure/queue/queue.service';
import { PLATFORM_SCHEDULES } from '../platform.schedule';
import { PlatformScheduler } from '../platform-scheduler.service';

const config = (workerEnabled: boolean): ConfigService =>
  ({
    get: (key: string) => (key === 'platform.workerEnabled' ? workerEnabled : undefined),
  }) as never;

describe('PlatformScheduler', () => {
  it('registers every nightly schedule on the platform queue at startup', async () => {
    const queue = { upsertSchedule: vi.fn(async () => undefined) };
    await new PlatformScheduler(config(true), queue as unknown as QueueService).onModuleInit();

    expect(queue.upsertSchedule).toHaveBeenCalledTimes(PLATFORM_SCHEDULES.length);
    expect(queue.upsertSchedule).toHaveBeenCalledWith(
      'platform',
      'jobs-prune-nightly',
      'jobs:prune',
      '0 3 * * *',
    );
  });

  it('registers nothing when the worker is switched off on this instance', async () => {
    const queue = { upsertSchedule: vi.fn(async () => undefined) };
    await new PlatformScheduler(config(false), queue as unknown as QueueService).onModuleInit();
    expect(queue.upsertSchedule).not.toHaveBeenCalled();
  });

  it('does not stop the API from starting when Redis cannot take the schedule', async () => {
    const queue = {
      upsertSchedule: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    };
    await expect(
      new PlatformScheduler(config(true), queue as unknown as QueueService).onModuleInit(),
    ).resolves.toBeUndefined();
  });
});
