import { DEFAULT_JOB_OPTIONS, JOB_TYPES } from '@serendeva/types';
import { describe, expect, it } from 'vitest';
import {
  JOBS_RECONCILE_EVERY_MINUTES,
  MS_PER_MINUTE,
  STALE_QUEUED_MS,
} from '../platform.constants';
import { PLATFORM_SCHEDULES } from '../platform.schedule';

describe('platform schedules and job retention', () => {
  it('reconciles stale jobs against BullMQ every few minutes, not only at night', () => {
    const schedule = PLATFORM_SCHEDULES.find((s) => s.id === 'jobs-reconcile');
    expect(schedule).toBeDefined();
    expect(schedule?.jobType).toBe(JOB_TYPES.ASSETS_SWEEP_ORPHANS);
    expect(schedule?.pattern).toBe(`*/${JOBS_RECONCILE_EVERY_MINUTES} * * * *`);
    // Only the stale-job part runs every few minutes: the R2 walks stay nightly.
    expect(schedule?.data).toEqual({ only: 'stale-jobs' });
  });

  it('keeps the nightly full sweep as it was', () => {
    const nightly = PLATFORM_SCHEDULES.find((s) => s.id === 'assets-sweep-nightly');
    expect(nightly?.pattern).toBe('30 2 * * *');
    expect(nightly?.data).toBeUndefined();
  });

  it('gives every schedule its own id, so BullMQ keeps one schedule each', () => {
    const ids = PLATFORM_SCHEDULES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps a finished job in BullMQ longer than a missed result can wait for the reconcile', () => {
    // A completion event the API missed is only repaired once the row is a candidate (queued for
    // STALE_QUEUED_MS) and a reconcile run comes round. If BullMQ has already dropped the finished job by
    // then, the reconcile cannot see the real result and fails a job that succeeded with TIMED_OUT.
    const retentionMs = DEFAULT_JOB_OPTIONS.removeOnComplete.age * 1000;
    const slowestRecoveryMs = STALE_QUEUED_MS + JOBS_RECONCILE_EVERY_MINUTES * MS_PER_MINUTE;
    const margin = 60 * MS_PER_MINUTE; // room for the API being down for a while
    expect(retentionMs).toBeGreaterThanOrEqual(slowestRecoveryMs + margin);
  });
});
