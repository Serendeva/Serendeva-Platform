import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infrastructure/database/prisma.service';
import { JobNotFoundException } from '../exceptions/jobs.exceptions';
import type { JobRow, JobViewService } from '../job-view.service';
import { JobsService } from '../jobs.service';

const ROW: JobRow = {
  id: 'job_1',
  type: 'garment:process',
  status: 'QUEUED',
  entityId: 'gar_1',
  entityType: 'garment',
  userId: 'u_1',
  result: null,
  errorCode: null,
  errorMessage: null,
  queuedAt: new Date('2026-10-18T08:00:00.000Z'),
  startedAt: null,
  completedAt: null,
};

function makeDeps(rows: JobRow[] = [ROW], total = rows.length) {
  const prisma = {
    processingJob: {
      findFirst: vi.fn(async (_args: unknown): Promise<JobRow | null> => rows[0] ?? null),
      findMany: vi.fn(async (_args: unknown) => rows),
      count: vi.fn(async (_args: unknown) => total),
    },
  };
  const view = { toResponse: vi.fn(async (row: JobRow) => ({ id: row.id })) };
  const service = new JobsService(
    prisma as unknown as PrismaService,
    view as unknown as JobViewService,
  );
  return { prisma, view, service };
}

describe('JobsService.get', () => {
  it('looks the job up by id AND owner, and returns the projected view', async () => {
    const { service, prisma, view } = makeDeps();
    const result = await service.get('u_1', 'job_1');
    expect(prisma.processingJob.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'job_1', userId: 'u_1' } }),
    );
    expect(view.toResponse).toHaveBeenCalledWith(ROW);
    expect(result).toEqual({ id: 'job_1' });
  });

  it('throws JOB_NOT_FOUND for an unknown or foreign job (same error for both)', async () => {
    const { service, prisma } = makeDeps([]);
    prisma.processingJob.findFirst.mockResolvedValue(null);
    await expect(service.get('u_1', 'someone_elses_job')).rejects.toBeInstanceOf(
      JobNotFoundException,
    );
  });

  it('selects only the columns the view needs (never payload or inputHash)', async () => {
    const { service, prisma } = makeDeps();
    await service.get('u_1', 'job_1');
    const arg = prisma.processingJob.findFirst.mock.calls[0]?.[0] as unknown as {
      select: Record<string, boolean>;
    };
    expect(Object.keys(arg.select).sort()).toEqual(
      [
        'completedAt',
        'entityId',
        'entityType',
        'errorCode',
        'errorMessage',
        'id',
        'queuedAt',
        'result',
        'startedAt',
        'status',
        'type',
        'userId',
      ].sort(),
    );
  });
});

describe('JobsService.list', () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps([ROW], 45);
  });

  const whereOf = (call: unknown): Record<string, unknown> =>
    (call as { where: Record<string, unknown> }).where;

  it('always scopes by the caller', async () => {
    await deps.service.list('u_1', { page: 1, pageSize: 20 });
    expect(whereOf(deps.prisma.processingJob.findMany.mock.calls[0]?.[0])).toMatchObject({
      userId: 'u_1',
    });
    expect(whereOf(deps.prisma.processingJob.count.mock.calls[0]?.[0])).toMatchObject({
      userId: 'u_1',
    });
  });

  it('expands status=active to QUEUED + PROCESSING', async () => {
    await deps.service.list('u_1', { page: 1, pageSize: 20, status: 'active' });
    expect(whereOf(deps.prisma.processingJob.findMany.mock.calls[0]?.[0])).toMatchObject({
      status: { in: ['QUEUED', 'PROCESSING'] },
    });
  });

  it('filters an exact status and a job type', async () => {
    await deps.service.list('u_1', {
      page: 1,
      pageSize: 20,
      status: 'COMPLETED',
      type: 'avatar:render-try-on',
    });
    expect(whereOf(deps.prisma.processingJob.findMany.mock.calls[0]?.[0])).toMatchObject({
      status: 'COMPLETED',
      type: 'avatar:render-try-on',
    });
  });

  it('applies no status/type filter when none is given', async () => {
    await deps.service.list('u_1', { page: 1, pageSize: 20 });
    const where = whereOf(deps.prisma.processingJob.findMany.mock.calls[0]?.[0]);
    expect(where).not.toHaveProperty('status');
    expect(where).not.toHaveProperty('type');
  });

  it('orders newest first with a stable tie-break and paginates', async () => {
    await deps.service.list('u_1', { page: 3, pageSize: 10 });
    expect(deps.prisma.processingJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ queuedAt: 'desc' }, { id: 'desc' }],
        skip: 20,
        take: 10,
      }),
    );
  });

  it('counts with the same where as the page query', async () => {
    await deps.service.list('u_1', { page: 1, pageSize: 20, status: 'FAILED' });
    expect(deps.prisma.processingJob.count.mock.calls[0]?.[0]).toEqual({
      where: whereOf(deps.prisma.processingJob.findMany.mock.calls[0]?.[0]),
    });
  });

  it('returns projected items and pagination meta', async () => {
    const result = await deps.service.list('u_1', { page: 2, pageSize: 20 });
    expect(result.items).toEqual([{ id: 'job_1' }]);
    expect(result.meta).toEqual({ page: 2, pageSize: 20, total: 45, totalPages: 3 });
  });

  it('returns an empty page (not an error) when the user has no jobs', async () => {
    const empty = makeDeps([], 0);
    const result = await empty.service.list('u_1', { page: 1, pageSize: 20 });
    expect(result.items).toEqual([]);
    expect(result.meta.total).toBe(0);
  });
});
