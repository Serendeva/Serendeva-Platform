import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ResultEnvelope } from '@serendeva/types';
import { JOB_ENDED_EVENT } from '../job-ended.event';
import { JobResultService } from '../job-result.service';
import type { JobResultHandler } from '../job-result-handler.interface';
import type { PromoteResult, ResultAssetsService } from '../result-assets.service';

function makeEnvelope(overrides: Partial<ResultEnvelope> = {}): ResultEnvelope {
  return {
    contractVersion: '1.0.0',
    jobId: 'job_1',
    type: 'garment:process',
    status: 'COMPLETED',
    entityId: 'gar_1',
    result: { ok: true },
    error: null,
    startedAt: '2026-07-31T10:00:00.000Z',
    finishedAt: '2026-07-31T10:00:05.000Z',
    workerVersion: 'test@1.0.0',
    ...overrides,
  };
}

function makePrisma() {
  const jobs = new Map<string, { id: string; status: string; userId?: string | null }>([
    ['job_1', { id: 'job_1', status: 'PROCESSING', userId: 'usr_1' }],
    ['job_terminal', { id: 'job_terminal', status: 'COMPLETED', userId: 'usr_1' }],
    ['job_ownerless', { id: 'job_ownerless', status: 'PROCESSING', userId: null }],
  ]);
  const tx = {
    processingJob: {
      updateMany: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string; status: { notIn: string[] } };
          data: Record<string, unknown>;
        }) => {
          const job = jobs.get(id);
          if (!job) throw new Error(`test setup failed: unknown job ${id}`);
          Object.assign(job, data);
          return { count: 1 };
        },
      ),
    },
  };
  return {
    processingJob: {
      updateMany: vi.fn(async (_args: unknown) => ({ count: 1 })),
      findUnique: vi.fn(
        async ({ where: { id } }: { where: { id: string } }) => jobs.get(id) ?? null,
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(tx)),
    jobs,
    tx,
  };
}

function makeHandler(jobType = 'garment:process'): JobResultHandler & {
  onCompleted: ReturnType<typeof vi.fn>;
  onFailed: ReturnType<typeof vi.fn>;
} {
  return {
    jobType: jobType as JobResultHandler['jobType'],
    onCompleted: vi.fn(async () => ({ entityId: 'gar_1' })),
    onFailed: vi.fn(async () => ({ entityId: 'gar_1' })),
  };
}

function makeResultAssets(promoted: PromoteResult = { status: 'promoted', keys: [] }) {
  return {
    promote: vi.fn(async (_assets: unknown): Promise<PromoteResult> => promoted),
    release: vi.fn(async (_keys: readonly string[]): Promise<void> => undefined),
  };
}

describe('JobResultService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let events: EventEmitter2;
  let service: JobResultService;
  let resultAssets: ReturnType<typeof makeResultAssets>;

  beforeEach(() => {
    prisma = makePrisma();
    events = { emit: vi.fn() } as unknown as EventEmitter2;
    resultAssets = makeResultAssets();
    service = new JobResultService(
      prisma as never,
      events,
      resultAssets as unknown as ResultAssetsService,
    );
  });

  it('should no-op when the jobId is unknown', async () => {
    await expect(service.handle(makeEnvelope({ jobId: 'job_missing' }))).resolves.toBe(
      'unknown-job',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op when the job is already terminal', async () => {
    await expect(service.handle(makeEnvelope({ jobId: 'job_terminal' }))).resolves.toBe(
      'already-terminal',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op and log when no handler is registered for the job type', async () => {
    await expect(service.handle(makeEnvelope({ type: 'avatar:generate' as never }))).resolves.toBe(
      'no-handler',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should transition the job and call the handler onCompleted inside one transaction', async () => {
    const handler = makeHandler();
    service.register(handler);

    await service.handle(makeEnvelope());

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tx.processingJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'job_1', status: { notIn: ['COMPLETED', 'FAILED'] } },
        data: expect.objectContaining({ status: 'COMPLETED' }),
      }),
    );
    expect(handler.onCompleted).toHaveBeenCalledWith(prisma.tx, prisma.jobs.get('job_1'), {
      ok: true,
    });
    expect(handler.onFailed).not.toHaveBeenCalled();
  });

  it('should call onFailed for a FAILED envelope', async () => {
    const handler = makeHandler();
    service.register(handler);
    const error = { code: 'BG_REMOVAL_FAILED', message: 'no person detected', retryable: false };

    await service.handle(makeEnvelope({ status: 'FAILED', result: null, error }));

    expect(handler.onFailed).toHaveBeenCalledWith(prisma.tx, prisma.jobs.get('job_1'), error);
    expect(handler.onCompleted).not.toHaveBeenCalled();
  });

  it('should emit garment.processed after the transaction commits', async () => {
    const handler = makeHandler();
    service.register(handler);

    await service.handle(makeEnvelope());

    expect(events.emit).toHaveBeenCalledWith('garment.processed', { entityId: 'gar_1' });
  });

  it('should emit avatar.try-on.processed when a try-on render completes, and nothing when it fails', async () => {
    const handler = makeHandler('avatar:render-try-on');
    handler.onCompleted.mockResolvedValue({ entityId: 'out_1' });
    handler.onFailed.mockResolvedValue({ entityId: 'out_1' });
    service.register(handler);

    await service.handle(makeEnvelope({ type: 'avatar:render-try-on' as never }));
    expect(events.emit).toHaveBeenCalledWith('avatar.try-on.processed', { entityId: 'out_1' });

    prisma.jobs.set('job_2', { id: 'job_2', status: 'PROCESSING', userId: 'usr_1' });
    (events.emit as ReturnType<typeof vi.fn>).mockClear();
    await service.handle(
      makeEnvelope({
        jobId: 'job_2',
        type: 'avatar:render-try-on' as never,
        status: 'FAILED',
        result: null,
        error: { code: 'RENDER_FAILED', message: 'x', retryable: false },
      }),
    );
    expect(events.emit).not.toHaveBeenCalledWith('avatar.try-on.processed', expect.anything());
  });

  describe('job.ended announcement', () => {
    const emitted = (bus: EventEmitter2): unknown[][] =>
      (bus.emit as ReturnType<typeof vi.fn>).mock.calls.filter(
        ([name]) => name === JOB_ENDED_EVENT,
      );

    it('announces a completed job once, to its owner, after the transaction', async () => {
      service.register(makeHandler());

      await service.handle(makeEnvelope());

      expect(emitted(events)).toEqual([[JOB_ENDED_EVENT, { jobId: 'job_1', userId: 'usr_1' }]]);
      const transactionDone = prisma.$transaction.mock.invocationCallOrder[0] ?? Infinity;
      const announced = (events.emit as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0] ?? 0;
      expect(announced).toBeGreaterThan(transactionDone);
    });

    it('announces a failed job too', async () => {
      service.register(makeHandler());
      const error = { code: 'BG_REMOVAL_FAILED', message: 'x', retryable: false };

      await service.handle(makeEnvelope({ status: 'FAILED', result: null, error }));

      expect(emitted(events)).toEqual([[JOB_ENDED_EVENT, { jobId: 'job_1', userId: 'usr_1' }]]);
    });

    it('stays silent for a duplicate delivery, an unknown job and a missing handler', async () => {
      service.register(makeHandler());
      await service.handle(makeEnvelope({ jobId: 'job_terminal' }));
      await service.handle(makeEnvelope({ jobId: 'job_missing' }));
      await service.handle(makeEnvelope({ type: 'avatar:generate' as never }));

      expect(emitted(events)).toHaveLength(0);
    });

    it('stays silent for a job that has no owner, but still records the result', async () => {
      const handler = makeHandler();
      service.register(handler);

      await service.handle(makeEnvelope({ jobId: 'job_ownerless' }));

      expect(handler.onCompleted).toHaveBeenCalledTimes(1);
      expect(emitted(events)).toHaveLength(0);
    });

    it('never fails a committed result when a listener throws', async () => {
      service.register(makeHandler());
      (events.emit as ReturnType<typeof vi.fn>).mockImplementation((name: string) => {
        if (name === JOB_ENDED_EVENT) throw new Error('listener blew up');
      });

      await expect(service.handle(makeEnvelope())).resolves.toBe('applied');
    });
  });

  it('should throw when registering two handlers for the same job type', () => {
    service.register(makeHandler());
    expect(() => service.register(makeHandler())).toThrow();
  });

  it('should only apply the handler and emit once when two concurrent deliveries race for the same job', async () => {
    // Simulate the TOCTOU race: both "deliveries" pass the pre-transaction
    // findUnique/terminal check (job is still PROCESSING), then race for the
    // atomic updateMany inside the transaction. In production, the second
    // delivery's updateMany matches zero rows because the first delivery's
    // transaction already flipped the row to terminal. Here we force
    // count: 0 directly on the second call rather than mutating the shared
    // `jobs` map to simulate that -- mutating it would make the *earlier*
    // terminal-job check short-circuit the second call before it ever
    // reaches updateMany, which would test the wrong branch.
    const racyPrisma = makePrisma();
    let call = 0;
    racyPrisma.tx.processingJob.updateMany.mockImplementation(async () => {
      call += 1;
      return call === 1 ? { count: 1 } : { count: 0 };
    });
    const racyEvents = { emit: vi.fn() } as unknown as EventEmitter2;
    const racyService = new JobResultService(
      racyPrisma as never,
      racyEvents,
      resultAssets as unknown as ResultAssetsService,
    );
    const handler = makeHandler();
    racyService.register(handler);

    await Promise.all([racyService.handle(makeEnvelope()), racyService.handle(makeEnvelope())]);

    expect(racyPrisma.tx.processingJob.updateMany).toHaveBeenCalledTimes(2);
    expect(handler.onCompleted).toHaveBeenCalledTimes(1);
    expect(handler.onFailed).not.toHaveBeenCalled();
    // Exactly one of each: the domain event and the job.ended announcement.
    expect(racyEvents.emit).toHaveBeenCalledTimes(2);
    expect(racyEvents.emit).toHaveBeenCalledWith('garment.processed', { entityId: 'gar_1' });
    expect(racyEvents.emit).toHaveBeenCalledWith(JOB_ENDED_EVENT, {
      jobId: 'job_1',
      userId: 'usr_1',
    });
  });

  describe('result files (docs/decisions/worker-bucket.md)', () => {
    const FILES = [
      'users/usr_1/garments/gar_1/processed.png',
      'users/usr_1/garments/gar_1/thumb.webp',
    ];

    function handlerWithFiles(): ReturnType<typeof makeHandler> {
      return Object.assign(makeHandler(), {
        resultAssets: vi.fn(() => ({ folder: 'users/usr_1/garments/gar_1/', keys: FILES })),
      });
    }

    it('promotes the files before the transaction and releases the staged copies after the commit', async () => {
      const order: string[] = [];
      const handler = handlerWithFiles();
      resultAssets.promote.mockImplementation(async () => {
        order.push('promote');
        return { status: 'promoted', keys: FILES };
      });
      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
        order.push('transaction');
        return fn(prisma.tx);
      });
      resultAssets.release.mockImplementation(async () => {
        order.push('release');
      });
      service.register(handler);

      await expect(service.handle(makeEnvelope())).resolves.toBe('applied');

      expect(order).toEqual(['promote', 'transaction', 'release']);
      expect(resultAssets.promote).toHaveBeenCalledWith({
        folder: 'users/usr_1/garments/gar_1/',
        keys: FILES,
      });
      expect(resultAssets.release).toHaveBeenCalledWith(FILES);
      expect(handler.onCompleted).toHaveBeenCalledTimes(1);
    });

    it("fails the job instead of completing it when the files are not the job's own", async () => {
      resultAssets.promote.mockResolvedValue({ status: 'refused', code: 'RESULT_KEYS_INVALID' });
      const handler = handlerWithFiles();
      service.register(handler);

      await expect(service.handle(makeEnvelope())).resolves.toBe('applied');

      expect(handler.onCompleted).not.toHaveBeenCalled();
      expect(handler.onFailed).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ code: 'RESULT_KEYS_INVALID', retryable: false }),
      );
      expect(prisma.jobs.get('job_1')).toMatchObject({
        status: 'FAILED',
        errorCode: 'RESULT_KEYS_INVALID',
      });
      expect(resultAssets.release).toHaveBeenCalledWith([]);
    });

    it('fails the job when a staged file is missing from the worker bucket', async () => {
      resultAssets.promote.mockResolvedValue({ status: 'refused', code: 'RESULT_ASSET_MISSING' });
      service.register(handlerWithFiles());

      await service.handle(makeEnvelope());

      expect(prisma.jobs.get('job_1')).toMatchObject({
        status: 'FAILED',
        errorCode: 'RESULT_ASSET_MISSING',
      });
    });

    it('leaves the job untouched when storage is down, so the delivery can be retried', async () => {
      resultAssets.promote.mockRejectedValue(new Error('connect ECONNREFUSED'));
      const handler = handlerWithFiles();
      service.register(handler);

      await expect(service.handle(makeEnvelope())).rejects.toThrow('ECONNREFUSED');

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.jobs.get('job_1')?.status).toBe('PROCESSING');
      expect(handler.onCompleted).not.toHaveBeenCalled();
    });

    it('still lets the handler reject a malformed result, as it always did', async () => {
      const handler = Object.assign(makeHandler(), {
        resultAssets: vi.fn(() => {
          throw new Error('malformed result');
        }),
      });
      service.register(handler);

      await expect(service.handle(makeEnvelope())).resolves.toBe('applied');

      expect(resultAssets.promote).not.toHaveBeenCalled();
      expect(handler.onCompleted).toHaveBeenCalledTimes(1);
    });

    it('does not look at files for a failed result', async () => {
      const handler = handlerWithFiles();
      service.register(handler);

      await service.handle(
        makeEnvelope({
          status: 'FAILED',
          result: null,
          error: { code: 'X', message: 'broke', retryable: false },
        }),
      );

      expect(handler.resultAssets).not.toHaveBeenCalled();
      expect(resultAssets.promote).not.toHaveBeenCalled();
    });

    it('does not look at files for a job type whose result names none', async () => {
      service.register(makeHandler());

      await service.handle(makeEnvelope());

      expect(resultAssets.promote).not.toHaveBeenCalled();
    });
  });

  describe('markProcessing', () => {
    it('moves an active job to PROCESSING and records when it started, once per attempt', async () => {
      await service.markProcessing('job_1');
      expect(prisma.processingJob.updateMany).toHaveBeenCalledWith({
        where: { id: 'job_1', status: { in: ['QUEUED', 'PROCESSING'] } },
        data: { status: 'PROCESSING', startedAt: expect.any(Date) },
      });
    });

    it('can never resurrect a terminal job (the guard is in the where clause)', async () => {
      await service.markProcessing('job_terminal');
      const arg = prisma.processingJob.updateMany.mock.calls[0]?.[0] as unknown as {
        where: { status: { in: string[] } };
      };
      expect(arg.where.status.in).not.toContain('COMPLETED');
      expect(arg.where.status.in).not.toContain('FAILED');
    });

    it('is a quiet no-op when the job is unknown', async () => {
      prisma.processingJob.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(service.markProcessing('missing')).resolves.toBeUndefined();
    });
  });

  describe('outcomes', () => {
    it('reports "applied" when the result won the transition', async () => {
      service.register(makeHandler());
      await expect(service.handle(makeEnvelope())).resolves.toBe('applied');
    });
  });

  describe('applyWorkerReturn (a result BullMQ kept)', () => {
    it('applies a valid envelope whose jobId matches the job', async () => {
      service.register(makeHandler());
      const envelope = makeEnvelope();
      await expect(service.applyWorkerReturn(envelope.jobId, envelope)).resolves.toBe('applied');
    });

    it('refuses a payload that is not a result envelope', async () => {
      service.register(makeHandler());
      await expect(service.applyWorkerReturn('job_1', { nonsense: true })).resolves.toBe(
        'rejected',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses an envelope that names a different job than the queue entry it came from', async () => {
      service.register(makeHandler());
      await expect(
        service.applyWorkerReturn('job_1', makeEnvelope({ jobId: 'job_other' })),
      ).resolves.toBe('rejected');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('applyWorkerFailure (a failure BullMQ kept)', () => {
    it('records the worker failure with its own reason', async () => {
      const handler = makeHandler();
      service.register(handler);
      await expect(service.applyWorkerFailure('job_1', 'garment:process', 'OOM', 5)).resolves.toBe(
        'applied',
      );
      expect(handler.onFailed).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ code: 'WORKER_FAILED', message: 'OOM' }),
      );
    });
  });
});
