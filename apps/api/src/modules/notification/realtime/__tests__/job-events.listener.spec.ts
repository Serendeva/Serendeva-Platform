import { WS_EVENTS, type JobResponse } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { RealtimeAuthService, RealtimeUnauthorizedException } from '../realtime-auth.service';
import { JobNotFoundException } from '../../../jobs/exceptions/jobs.exceptions';
import type { JobsService } from '../../../jobs/jobs.service';
import type { PushNotifierService } from '../../push/push-notifier.service';
import { JobEventsListener } from '../job-events.listener';
import type { RealtimeEmitterService } from '../realtime-emitter.service';

const job = (overrides: Partial<JobResponse> = {}): JobResponse => ({
  id: 'job_1',
  type: 'garment:process',
  status: 'COMPLETED',
  progress: 100,
  entityId: 'gar_1',
  entityType: 'garment',
  result: { garmentId: 'gar_1', category: 'TOP', primaryColor: '#fff' },
  error: null,
  queuedAt: '2026-10-18T08:00:00.000Z',
  startedAt: null,
  completedAt: '2026-10-18T08:00:20.000Z',
  ...overrides,
});

function make(found: JobResponse | Error, ownerActive = true) {
  const jobs = {
    get: vi.fn(async () => {
      if (found instanceof Error) throw found;
      return found;
    }),
  };
  const emitter = { emitToUser: vi.fn() };
  const pushes = {
    jobEnded: vi.fn(async () => undefined),
    suggestionsReady: vi.fn(async () => undefined),
  };
  const auth = {
    assertActive: vi.fn(async () => {
      if (!ownerActive) throw new RealtimeUnauthorizedException();
    }),
  };
  const listener = new JobEventsListener(
    jobs as unknown as JobsService,
    emitter as unknown as RealtimeEmitterService,
    pushes as unknown as PushNotifierService,
    auth as unknown as RealtimeAuthService,
  );
  return { jobs, emitter, pushes, listener };
}

const recommended = (overrides: Partial<JobResponse> = {}): JobResponse =>
  job({
    type: 'outfit:recommend',
    entityType: 'suggestions',
    entityId: 'DAILY',
    result: { outfitIds: ['o_1', 'o_2'] },
    ...overrides,
  });

describe('JobEventsListener.onJobEnded - outfit suggestions', () => {
  it('also pushes outfit:suggested with the new outfit ids when a daily run completes', async () => {
    const { listener, emitter } = make(recommended());
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.JOB_COMPLETED, {
      jobId: 'job_1',
      type: 'outfit:recommend',
      entityId: 'DAILY',
      result: { outfitIds: ['o_1', 'o_2'] },
    });
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.OUTFIT_SUGGESTED, {
      outfitIds: ['o_1', 'o_2'],
      requestType: 'DAILY',
    });
  });

  it('labels a run that is not the daily one as an EVENT request', async () => {
    const { listener, emitter } = make(recommended({ entityId: 'cal_1' }));
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.OUTFIT_SUGGESTED, {
      outfitIds: ['o_1', 'o_2'],
      requestType: 'EVENT',
    });
  });

  it('does not announce suggestions when there are none, or the run failed', async () => {
    const empty = make(recommended({ result: { outfitIds: [] } }));
    await empty.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(empty.emitter.emitToUser).toHaveBeenCalledTimes(1); // job:completed only

    const failed = make(
      recommended({ status: 'FAILED', result: null, error: { code: 'TIMED_OUT', message: 'x' } }),
    );
    await failed.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(failed.emitter.emitToUser).toHaveBeenCalledTimes(1); // job:failed only
    expect(failed.emitter.emitToUser).not.toHaveBeenCalledWith(
      'u_1',
      WS_EVENTS.OUTFIT_SUGGESTED,
      expect.anything(),
    );
  });

  it('does not push suggestions for other job types', async () => {
    const { listener, emitter } = make(job());
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(emitter.emitToUser).not.toHaveBeenCalledWith(
      'u_1',
      WS_EVENTS.OUTFIT_SUGGESTED,
      expect.anything(),
    );
  });
});

describe('JobEventsListener.onJobEnded - push', () => {
  it('hands a finished job to the push notifier, which decides whether it is worth a push', async () => {
    const done = make(job());
    await done.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(done.pushes.jobEnded).toHaveBeenCalledWith('u_1', job());

    const failedJob = job({ status: 'FAILED', result: null, error: { code: 'X', message: 'y' } });
    const failed = make(failedJob);
    await failed.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(failed.pushes.jobEnded).toHaveBeenCalledWith('u_1', failedJob);
  });

  it('does not push for a job that is not finished, or that could not be found', async () => {
    const running = make(job({ status: 'PROCESSING', result: null }));
    await running.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(running.pushes.jobEnded).not.toHaveBeenCalled();

    const missing = make(new JobNotFoundException());
    await missing.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(missing.pushes.jobEnded).not.toHaveBeenCalled();
  });

  it('tells the person their suggestions are ready only when the run stored outfits', async () => {
    const withOutfits = make(recommended());
    await withOutfits.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(withOutfits.pushes.suggestionsReady).toHaveBeenCalledWith('u_1');

    const empty = make(recommended({ result: { outfitIds: [] } }));
    await empty.listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(empty.pushes.suggestionsReady).not.toHaveBeenCalled();
  });

  it('does not send the "today\'s outfits" push for an event\'s suggestions, which are announced over the socket only', async () => {
    const { listener, emitter, pushes } = make(recommended({ entityId: 'cal_1' }));
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.OUTFIT_SUGGESTED, {
      outfitIds: ['o_1', 'o_2'],
      requestType: 'EVENT',
    });
    expect(pushes.suggestionsReady).not.toHaveBeenCalled();
  });
});

describe('JobEventsListener.onJobEnded - switched-off owner (#310)', () => {
  it('sends nothing over a socket still open for a suspended account', async () => {
    const { emitter, pushes, listener } = make(recommended(), false);
    await listener.onJobEnded({ jobId: 'job_1', userId: 'usr_1' });
    expect(emitter.emitToUser).not.toHaveBeenCalled();
    expect(pushes.jobEnded).not.toHaveBeenCalled();
    expect(pushes.suggestionsReady).not.toHaveBeenCalled();
  });
});

describe('JobEventsListener.onJobEnded', () => {
  it('loads the job as its owner and pushes job:completed with the safe projection', async () => {
    const { listener, jobs, emitter } = make(job());
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(jobs.get).toHaveBeenCalledWith('u_1', 'job_1');
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.JOB_COMPLETED, {
      jobId: 'job_1',
      type: 'garment:process',
      entityId: 'gar_1',
      result: { garmentId: 'gar_1', category: 'TOP', primaryColor: '#fff' },
    });
  });

  it('pushes job:failed with the sanitized error', async () => {
    const { listener, emitter } = make(
      job({
        status: 'FAILED',
        result: null,
        error: { code: 'WORKER_FAILED', message: 'Processing failed. Please try again.' },
      }),
    );
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    expect(emitter.emitToUser).toHaveBeenCalledWith('u_1', WS_EVENTS.JOB_FAILED, {
      jobId: 'job_1',
      type: 'garment:process',
      entityId: 'gar_1',
      error: { code: 'WORKER_FAILED', message: 'Processing failed. Please try again.' },
    });
  });

  it('falls back to a generic error if a FAILED job somehow has none', async () => {
    const { listener, emitter } = make(job({ status: 'FAILED', result: null, error: null }));
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    const [, , payload] = emitter.emitToUser.mock.calls[0] ?? [];
    expect((payload as { error: { code: string } }).error.code).toBe('UNKNOWN');
  });

  it.each(['QUEUED', 'PROCESSING'] as const)(
    'ignores a job that is not finished (%s)',
    async (status) => {
      const { listener, emitter } = make(job({ status, result: null }));
      await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
      expect(emitter.emitToUser).not.toHaveBeenCalled();
    },
  );

  it('does nothing for a job the user does not own / that no longer exists', async () => {
    const { listener, emitter } = make(new JobNotFoundException());
    await expect(listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' })).resolves.toBeUndefined();
    expect(emitter.emitToUser).not.toHaveBeenCalled();
  });

  it('swallows any failure: a realtime problem must never affect job processing', async () => {
    const { listener } = make(new Error('db down'));
    await expect(listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' })).resolves.toBeUndefined();
  });

  it('never puts the stored payload, keys or internal fields on the wire', async () => {
    const { listener, emitter } = make(job());
    await listener.onJobEnded({ jobId: 'job_1', userId: 'u_1' });
    const sent = JSON.stringify(emitter.emitToUser.mock.calls[0]?.[2]);
    expect(sent).not.toMatch(/payload|inputHash|traceId|errorMessage|userId|users\//);
  });
});
