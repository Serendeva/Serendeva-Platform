import { WS_EVENTS, type JobResponse } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { JobNotFoundException } from '../../../jobs/exceptions/jobs.exceptions';
import type { JobsService } from '../../../jobs/jobs.service';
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

function make(found: JobResponse | Error) {
  const jobs = {
    get: vi.fn(async () => {
      if (found instanceof Error) throw found;
      return found;
    }),
  };
  const emitter = { emitToUser: vi.fn() };
  const listener = new JobEventsListener(
    jobs as unknown as JobsService,
    emitter as unknown as RealtimeEmitterService,
  );
  return { jobs, emitter, listener };
}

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
