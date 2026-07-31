import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ResultEnvelope } from '@serendeva/types';
import { JobResultService } from '../job-result.service';
import type { JobResultHandler } from '../job-result-handler.interface';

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
  const jobs = new Map<string, { id: string; status: string }>([
    ['job_1', { id: 'job_1', status: 'PROCESSING' }],
    ['job_terminal', { id: 'job_terminal', status: 'COMPLETED' }],
  ]);
  const tx = {
    processingJob: {
      update: vi.fn(
        async ({
          where: { id },
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const job = jobs.get(id);
          if (!job) throw new Error(`test setup failed: unknown job ${id}`);
          Object.assign(job, data);
          return job;
        },
      ),
    },
  };
  return {
    processingJob: {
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

describe('JobResultService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let events: EventEmitter2;
  let service: JobResultService;

  beforeEach(() => {
    prisma = makePrisma();
    events = { emit: vi.fn() } as unknown as EventEmitter2;
    service = new JobResultService(prisma as never, events);
  });

  it('should no-op when the jobId is unknown', async () => {
    await expect(service.handle(makeEnvelope({ jobId: 'job_missing' }))).resolves.toBeUndefined();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op when the job is already terminal', async () => {
    await service.handle(makeEnvelope({ jobId: 'job_terminal' }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should no-op and log when no handler is registered for the job type', async () => {
    await service.handle(makeEnvelope({ type: 'avatar:generate' as never }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('should transition the job and call the handler onCompleted inside one transaction', async () => {
    const handler = makeHandler();
    service.register(handler);

    await service.handle(makeEnvelope());

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tx.processingJob.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'job_1' },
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

  it('should throw when registering two handlers for the same job type', () => {
    service.register(makeHandler());
    expect(() => service.register(makeHandler())).toThrow();
  });
});
