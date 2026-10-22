import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { QueueService } from '../../../infrastructure/queue/queue.service';
import { PLATFORM_SCHEDULES } from '../platform.schedule';
import { PlatformScheduler, SYNC_SHUTDOWN_WAIT_MS } from '../platform-scheduler.service';

const config = (workerEnabled: boolean): ConfigService =>
  ({
    get: (key: string) => (key === 'platform.workerEnabled' ? workerEnabled : undefined),
  }) as never;

const scheduler = (
  workerEnabled: boolean,
  syncSchedules: () => Promise<void>,
): { scheduler: PlatformScheduler; sync: ReturnType<typeof vi.fn> } => {
  const sync = vi.fn(syncSchedules);
  return {
    sync,
    scheduler: new PlatformScheduler(config(workerEnabled), {
      syncSchedules: sync,
    } as unknown as QueueService),
  };
};

describe('PlatformScheduler', () => {
  it('syncs the declared schedules onto the platform queue at startup', () => {
    const { scheduler: s, sync } = scheduler(true, async () => undefined);
    s.onModuleInit();
    expect(sync).toHaveBeenCalledWith('platform', PLATFORM_SCHEDULES);
  });

  it('registers nothing when the worker is switched off on this instance', () => {
    const { scheduler: s, sync } = scheduler(false, async () => undefined);
    s.onModuleInit();
    expect(sync).not.toHaveBeenCalled();
  });

  it('does not wait for Redis: a Redis that never answers must not hold up API startup', () => {
    const { scheduler: s } = scheduler(true, () => new Promise<void>(() => undefined));
    // Returns synchronously; if it awaited the sync, Nest would wait on it forever.
    expect(s.onModuleInit()).toBeUndefined();
  });

  it('logs and carries on when Redis refuses the schedule', async () => {
    const { scheduler: s } = scheduler(true, async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(() => s.onModuleInit()).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
  });

  describe('on shutdown', () => {
    it('waits for a sync that is still running, so the queues are not closed under it', async () => {
      let finish: () => void = () => undefined;
      const { scheduler: s } = scheduler(
        true,
        () => new Promise<void>((resolve) => (finish = resolve)),
      );
      s.onModuleInit();

      let destroyed = false;
      const destroying = s.onModuleDestroy().then(() => {
        destroyed = true;
      });
      await new Promise((resolve) => setImmediate(resolve));
      expect(destroyed).toBe(false);

      finish();
      await destroying;
      expect(destroyed).toBe(true);
    });

    it('does not hang when Redis never answers: it gives up after a short bound', async () => {
      vi.useFakeTimers();
      try {
        const { scheduler: s } = scheduler(true, () => new Promise<void>(() => undefined));
        s.onModuleInit();

        const destroying = s.onModuleDestroy();
        await vi.advanceTimersByTimeAsync(SYNC_SHUTDOWN_WAIT_MS);
        await expect(destroying).resolves.toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns at once when there was nothing to sync', async () => {
      const { scheduler: s } = scheduler(false, async () => undefined);
      s.onModuleInit();
      await expect(s.onModuleDestroy()).resolves.toBeUndefined();
    });

    it('returns normally when the sync had failed', async () => {
      const { scheduler: s } = scheduler(true, async () => {
        throw new Error('ECONNREFUSED');
      });
      s.onModuleInit();
      await expect(s.onModuleDestroy()).resolves.toBeUndefined();
    });
  });
});
