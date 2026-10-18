import { Injectable } from '@nestjs/common';
import type { Prisma } from '@serendeva/database';
import {
  buildPaginationMeta,
  type JobListQuery,
  type JobResponse,
  type PaginationMeta,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { JobNotFoundException } from './exceptions/jobs.exceptions';
import { JobViewService } from './job-view.service';

/** Exactly the columns `JobViewService` reads: `payload`, `inputHash` etc. are never loaded. */
const JOB_SELECT = {
  id: true,
  type: true,
  status: true,
  entityId: true,
  entityType: true,
  userId: true,
  result: true,
  errorCode: true,
  errorMessage: true,
  queuedAt: true,
  startedAt: true,
  completedAt: true,
} satisfies Prisma.ProcessingJobSelect;

const ACTIVE_STATUSES = ['QUEUED', 'PROCESSING'] as const;

/** Owner-scoped reads of the caller's own async jobs (`GET /jobs`, `GET /jobs/:jobId`). */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly view: JobViewService,
  ) {}

  async get(userId: string, jobId: string): Promise<JobResponse> {
    const row = await this.prisma.processingJob.findFirst({
      where: { id: jobId, userId },
      select: JOB_SELECT,
    });
    if (!row) throw new JobNotFoundException();
    return this.view.toResponse(row);
  }

  async list(
    userId: string,
    query: JobListQuery,
  ): Promise<{ items: JobResponse[]; meta: PaginationMeta }> {
    const where = this.buildWhere(userId, query);
    const [rows, total] = await Promise.all([
      this.prisma.processingJob.findMany({
        where,
        select: JOB_SELECT,
        orderBy: [{ queuedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.processingJob.count({ where }),
    ]);
    const items = await Promise.all(rows.map((row) => this.view.toResponse(row)));
    return { items, meta: buildPaginationMeta(query.page, query.pageSize, total) };
  }

  private buildWhere(userId: string, query: JobListQuery): Prisma.ProcessingJobWhereInput {
    const where: Prisma.ProcessingJobWhereInput = { userId };
    if (query.status === 'active') where.status = { in: [...ACTIVE_STATUSES] };
    else if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    return where;
  }
}
