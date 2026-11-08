import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JobsPruneHandler } from '../handlers/jobs-prune.handler';
import {
  DATA_EXPORT_RECORD_RETENTION_DAYS,
  JOBS_PRUNE_BATCH_SIZE,
  PROCESSING_JOB_RETENTION_DAYS,
  REFRESH_TOKEN_GRACE_DAYS,
} from '../platform.constants';

const NOW = new Date('2026-10-21T03:00:00.000Z');
const daysBefore = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);

function makePrisma(
  jobBatches: string[][] = [],
  tokenBatches: string[][] = [],
  exportBatches: string[][] = [],
) {
  const jobs = [...jobBatches];
  const tokens = [...tokenBatches];
  const exportRows = [...exportBatches];
  const prisma = {
    processingJob: {
      findMany: vi.fn(async () => (jobs.shift() ?? []).map((id) => ({ id }))),
      deleteMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({
        count: where.id.in.length,
      })),
    },
    dataExport: {
      findMany: vi.fn(async () => (exportRows.shift() ?? []).map((id) => ({ id }))),
      deleteMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({
        count: where.id.in.length,
      })),
    },
    refreshToken: {
      findMany: vi.fn(async () => (tokens.shift() ?? []).map((id) => ({ id }))),
      deleteMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({
        count: where.id.in.length,
      })),
    },
  };
  return { prisma, handler: new JobsPruneHandler(prisma as unknown as PrismaService) };
}

const ids = (n: number, prefix: string): string[] =>
  Array.from({ length: n }, (_v, i) => `${prefix}${i}`);

describe('JobsPruneHandler', () => {
  it('handles the jobs:prune job type', () => {
    expect(makePrisma().handler.jobType).toBe('jobs:prune');
  });

  it('only selects finished jobs older than the 30-day retention', async () => {
    const { prisma, handler } = makePrisma();
    await handler.prune(NOW);
    expect(PROCESSING_JOB_RETENTION_DAYS).toBe(30);
    expect(prisma.processingJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ['COMPLETED', 'FAILED'] },
          queuedAt: { lt: daysBefore(30) },
        },
      }),
    );
  });

  it('selects refresh tokens that expired more than 7 days ago, revoked or not', async () => {
    const { prisma, handler } = makePrisma();
    await handler.prune(NOW);
    expect(REFRESH_TOKEN_GRACE_DAYS).toBe(7);
    expect(prisma.refreshToken.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        // Not on `revokedAt`: a revoked row is the evidence that lets a replayed token revoke its whole
        // family, so it has to live as long as the token itself could still be presented.
        where: { expiresAt: { lt: daysBefore(7) } },
      }),
    );
  });

  it('drops export records 30 days after they were requested, whatever their status', async () => {
    const { prisma, handler } = makePrisma([], [], [['e1', 'e2']]);
    const result = await handler.prune(NOW);
    expect(DATA_EXPORT_RECORD_RETENTION_DAYS).toBe(30);
    // The file itself is gone after 7 days (lifecycle rule); this only removes the record.
    expect(prisma.dataExport.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { requestedAt: { lt: daysBefore(30) } } }),
    );
    expect(prisma.dataExport.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['e1', 'e2'] } },
    });
    expect(result.dataExports).toBe(2);
  });

  it('deletes by id and reports how many rows went', async () => {
    const { prisma, handler } = makePrisma([['j1', 'j2']], [['t1']]);
    const result = await handler.prune(NOW);
    expect(prisma.processingJob.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['j1', 'j2'] } },
    });
    expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['t1'] } } });
    expect(result).toEqual({ processingJobs: 2, refreshTokens: 1, dataExports: 0 });
  });

  it('keeps going in batches until a short batch says the table is clear', async () => {
    const full = ids(JOBS_PRUNE_BATCH_SIZE, 'a');
    const { prisma, handler } = makePrisma([full, full, ['last']]);
    const result = await handler.prune(NOW);
    expect(prisma.processingJob.findMany).toHaveBeenCalledTimes(3);
    expect(result.processingJobs).toBe(JOBS_PRUNE_BATCH_SIZE * 2 + 1);
  });

  it('asks for at most one batch per query', async () => {
    const { prisma, handler } = makePrisma();
    await handler.prune(NOW);
    expect(prisma.processingJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: JOBS_PRUNE_BATCH_SIZE, select: { id: true } }),
    );
  });

  it('does not delete when nothing matches', async () => {
    const { prisma, handler } = makePrisma();
    const result = await handler.prune(NOW);
    expect(prisma.processingJob.deleteMany).not.toHaveBeenCalled();
    expect(prisma.refreshToken.deleteMany).not.toHaveBeenCalled();
    expect(result).toEqual({ processingJobs: 0, refreshTokens: 0, dataExports: 0 });
  });
});
