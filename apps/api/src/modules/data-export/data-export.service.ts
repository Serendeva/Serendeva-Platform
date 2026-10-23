import { Injectable, Logger } from '@nestjs/common';
import {
  DATA_EXPORT_DAILY_LIMIT,
  DATA_EXPORT_STATUS,
  JOB_TYPES,
  QUEUE_NAMES,
  type DataExportStatus,
  type DataExportStatusResponse,
} from '@serendeva/types';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { isUniqueViolation } from '../../infrastructure/database/prisma-errors';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  DATA_EXPORT_FAILURE,
  DATA_EXPORT_QUOTA_WINDOW_MS,
  DATA_EXPORT_STALE_MS,
} from './data-export.constants';
import {
  ExportAlreadyRunningException,
  ExportNotFoundException,
  ExportQuotaExceededException,
} from './exceptions/data-export.exceptions';

const SELECT = {
  id: true,
  status: true,
  objectKey: true,
  requestedAt: true,
  readyAt: true,
  expiresAt: true,
} as const;

interface ExportRow {
  readonly id: string;
  readonly status: 'PENDING' | 'READY' | 'FAILED';
  readonly objectKey: string | null;
  readonly requestedAt: Date;
  readonly readyAt: Date | null;
  readonly expiresAt: Date | null;
}

/**
 * `POST`/`GET /users/me/data-export`: the request side of "download my data" (DATA_LIFECYCLE.md §4).
 * A request writes a `DataExport` row, then queues the `user:export` platform job that builds the file.
 * Everything here is scoped to the caller's own rows. The storage key never leaves the service: a read
 * mints a one-hour signed link from it.
 */
@Injectable()
export class DataExportService {
  private readonly logger = new Logger(DataExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly storage: StorageService,
  ) {}

  async request(userId: string, traceId: string): Promise<DataExportStatusResponse> {
    await this.failStaleExports(userId);

    if (
      await this.prisma.dataExport.findFirst({
        where: { userId, status: 'PENDING' },
        select: { id: true },
      })
    ) {
      throw new ExportAlreadyRunningException();
    }
    const usedToday = await this.prisma.dataExport.count({
      // A failed export (ours: a crash, a timeout) does not use up the user's quota.
      where: {
        userId,
        status: { not: 'FAILED' },
        requestedAt: { gte: new Date(Date.now() - DATA_EXPORT_QUOTA_WINDOW_MS) },
      },
    });
    if (usedToday >= DATA_EXPORT_DAILY_LIMIT) throw new ExportQuotaExceededException();

    let created: ExportRow;
    try {
      created = await this.prisma.dataExport.create({ data: { userId }, select: SELECT });
    } catch (err) {
      // The partial unique index (one PENDING per user) beat the check above: a racing request won.
      if (isUniqueViolation(err)) throw new ExportAlreadyRunningException();
      throw err;
    }

    try {
      await this.queue.enqueue(
        QUEUE_NAMES.PLATFORM,
        JOB_TYPES.USER_EXPORT,
        created.id,
        traceId,
        userId,
        {
          exportId: created.id,
        },
      );
    } catch (err) {
      await this.markEnqueueFailed(created.id);
      throw err;
    }
    return this.toResponse(created);
  }

  async getLatest(userId: string): Promise<DataExportStatusResponse> {
    await this.failStaleExports(userId);
    const latest = await this.prisma.dataExport.findFirst({
      where: { userId },
      orderBy: { requestedAt: 'desc' },
      select: SELECT,
    });
    if (!latest) throw new ExportNotFoundException();
    return this.toResponse(latest);
  }

  /** A PENDING row that has outlived any healthy run lost its job: fail it so the user can ask again. */
  private async failStaleExports(userId: string): Promise<void> {
    await this.prisma.dataExport.updateMany({
      where: {
        userId,
        status: 'PENDING',
        requestedAt: { lt: new Date(Date.now() - DATA_EXPORT_STALE_MS) },
      },
      data: { status: 'FAILED', errorCode: DATA_EXPORT_FAILURE.TIMED_OUT },
    });
  }

  /** Best effort: the caller is about to get the queue's error, and the stale check frees the slot later anyway. */
  private async markEnqueueFailed(exportId: string): Promise<void> {
    try {
      await this.prisma.dataExport.updateMany({
        where: { id: exportId, status: 'PENDING' },
        data: { status: 'FAILED', errorCode: DATA_EXPORT_FAILURE.ENQUEUE_FAILED },
      });
    } catch (err) {
      this.logger.error(
        `Could not mark export ${exportId} failed after an enqueue error: ${String(err)}`,
      );
    }
  }

  private async toResponse(row: ExportRow): Promise<DataExportStatusResponse> {
    const expired =
      row.status === 'READY' && row.expiresAt !== null && row.expiresAt.getTime() <= Date.now();
    const status: DataExportStatus = expired ? DATA_EXPORT_STATUS.EXPIRED : row.status;
    const downloadUrl =
      status === DATA_EXPORT_STATUS.READY && row.objectKey
        ? await this.storage.getSignedUrl(row.objectKey, 3600)
        : null;
    return {
      id: row.id,
      status,
      requestedAt: row.requestedAt.toISOString(),
      readyAt: row.readyAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      downloadUrl,
    };
  }
}
