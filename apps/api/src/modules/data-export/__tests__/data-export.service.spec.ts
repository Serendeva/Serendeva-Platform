import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_EXPORT_DAILY_LIMIT } from '@serendeva/types';
import { DATA_EXPORT_FAILURE, DATA_EXPORT_STALE_MS } from '../data-export.constants';
import { DataExportService } from '../data-export.service';
import {
  ExportAlreadyRunningException,
  ExportNotFoundException,
  ExportQuotaExceededException,
} from '../exceptions/data-export.exceptions';

const NOW = new Date('2026-10-23T08:00:00.000Z');
const HOUR = 3_600_000;

interface Row {
  id: string;
  status: 'PENDING' | 'READY' | 'FAILED';
  objectKey: string | null;
  requestedAt: Date;
  readyAt: Date | null;
  expiresAt: Date | null;
}
const row = (over: Partial<Row> = {}): Row => ({
  id: 'exp_1',
  status: 'PENDING',
  objectKey: null,
  requestedAt: NOW,
  readyAt: null,
  expiresAt: null,
  ...over,
});

describe('DataExportService', () => {
  const dataExport = {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  };
  const queue = { enqueue: vi.fn() };
  const storage = { getSignedUrl: vi.fn() };
  let service: DataExportService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW });
    dataExport.updateMany.mockResolvedValue({ count: 0 });
    dataExport.findFirst.mockResolvedValue(null);
    dataExport.count.mockResolvedValue(0);
    dataExport.create.mockResolvedValue(row());
    queue.enqueue.mockResolvedValue(undefined);
    storage.getSignedUrl.mockResolvedValue('https://files.test/signed');
    service = new DataExportService({ dataExport } as never, queue as never, storage as never);
  });

  describe('request', () => {
    it('creates the row first, then queues a user:export job whose id is the export id', async () => {
      const result = await service.request('usr_1', 'req_9');

      expect(dataExport.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { userId: 'usr_1' } }),
      );
      expect(queue.enqueue).toHaveBeenCalledWith(
        'platform',
        'user:export',
        'exp_1',
        'req_9',
        'usr_1',
        { exportId: 'exp_1' },
      );
      expect(dataExport.create.mock.invocationCallOrder[0]).toBeLessThan(
        queue.enqueue.mock.invocationCallOrder[0] ?? 0,
      );
      expect(result).toEqual({
        id: 'exp_1',
        status: 'PENDING',
        requestedAt: NOW.toISOString(),
        readyAt: null,
        expiresAt: null,
        downloadUrl: null,
      });
    });

    it('fails the caller own overdue exports first, so a lost job never blocks a new request', async () => {
      await service.request('usr_1', 'req_9');

      expect(dataExport.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'usr_1',
          status: 'PENDING',
          requestedAt: { lt: new Date(NOW.getTime() - DATA_EXPORT_STALE_MS) },
        },
        data: { status: 'FAILED', errorCode: DATA_EXPORT_FAILURE.TIMED_OUT },
      });
    });

    it('answers 409 while another export is still pending, and queues nothing', async () => {
      dataExport.findFirst.mockResolvedValueOnce({ id: 'exp_0' });

      await expect(service.request('usr_1', 'r')).rejects.toBeInstanceOf(
        ExportAlreadyRunningException,
      );
      expect(dataExport.create).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('answers 409 when a racing request wins the unique pending slot', async () => {
      dataExport.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
      );

      await expect(service.request('usr_1', 'r')).rejects.toBeInstanceOf(
        ExportAlreadyRunningException,
      );
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('answers 429 once the daily limit of non-failed exports is used, counting a rolling 24 h', async () => {
      dataExport.count.mockResolvedValueOnce(DATA_EXPORT_DAILY_LIMIT);

      await expect(service.request('usr_1', 'r')).rejects.toBeInstanceOf(
        ExportQuotaExceededException,
      );
      expect(dataExport.count).toHaveBeenCalledWith({
        where: {
          userId: 'usr_1',
          status: { not: 'FAILED' },
          requestedAt: { gte: new Date(NOW.getTime() - 24 * HOUR) },
        },
      });
      expect(dataExport.create).not.toHaveBeenCalled();
    });

    it('allows the last export of the day', async () => {
      dataExport.count.mockResolvedValueOnce(DATA_EXPORT_DAILY_LIMIT - 1);
      await expect(service.request('usr_1', 'r')).resolves.toMatchObject({ status: 'PENDING' });
    });

    it('frees the slot and rethrows when the job cannot be queued', async () => {
      queue.enqueue.mockRejectedValueOnce(new Error('redis down'));

      await expect(service.request('usr_1', 'r')).rejects.toThrow('redis down');
      expect(dataExport.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'exp_1', status: 'PENDING' },
        data: { status: 'FAILED', errorCode: DATA_EXPORT_FAILURE.ENQUEUE_FAILED },
      });
    });
  });

  describe('getLatest', () => {
    it('is a 404 when the caller never asked for an export', async () => {
      await expect(service.getLatest('usr_1')).rejects.toBeInstanceOf(ExportNotFoundException);
    });

    it('reads only the caller newest export', async () => {
      dataExport.findFirst.mockResolvedValueOnce(row());
      await service.getLatest('usr_1');
      expect(dataExport.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'usr_1' }, orderBy: { requestedAt: 'desc' } }),
      );
    });

    it('reports a pending export with no link', async () => {
      dataExport.findFirst.mockResolvedValueOnce(row());
      await expect(service.getLatest('usr_1')).resolves.toMatchObject({
        status: 'PENDING',
        downloadUrl: null,
      });
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
    });

    it('mints a one-hour link for a ready export, from the stored key', async () => {
      const readyAt = new Date(NOW.getTime() - HOUR);
      dataExport.findFirst.mockResolvedValueOnce(
        row({
          status: 'READY',
          objectKey: 'tmp/exports/usr_1/exp_1.json',
          readyAt,
          expiresAt: new Date(readyAt.getTime() + 7 * 24 * HOUR),
        }),
      );

      const result = await service.getLatest('usr_1');

      expect(storage.getSignedUrl).toHaveBeenCalledWith('tmp/exports/usr_1/exp_1.json', 3600);
      expect(result).toMatchObject({
        status: 'READY',
        downloadUrl: 'https://files.test/signed',
        readyAt: readyAt.toISOString(),
      });
      expect(JSON.stringify(result)).not.toContain('tmp/exports');
    });

    it('calls a ready export past its expiry EXPIRED and gives no link', async () => {
      dataExport.findFirst.mockResolvedValueOnce(
        row({
          status: 'READY',
          objectKey: 'tmp/exports/usr_1/exp_1.json',
          readyAt: new Date(NOW.getTime() - 8 * 24 * HOUR),
          expiresAt: new Date(NOW.getTime() - 24 * HOUR),
        }),
      );

      await expect(service.getLatest('usr_1')).resolves.toMatchObject({
        status: 'EXPIRED',
        downloadUrl: null,
      });
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
    });

    it('reports a failed export as FAILED, so the app offers a new request', async () => {
      dataExport.findFirst.mockResolvedValueOnce(row({ status: 'FAILED' }));
      await expect(service.getLatest('usr_1')).resolves.toMatchObject({ status: 'FAILED' });
    });

    it('reaps a stuck export before it answers', async () => {
      await expect(service.getLatest('usr_1')).rejects.toBeInstanceOf(ExportNotFoundException);
      expect(dataExport.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'FAILED', errorCode: DATA_EXPORT_FAILURE.TIMED_OUT },
        }),
      );
    });
  });
});
