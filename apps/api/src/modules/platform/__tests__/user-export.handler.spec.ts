import { UnrecoverableError, type Job } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_EXPORT_TTL_DAYS } from '@serendeva/types';
import { UserExportHandler } from '../handlers/user-export.handler';

const KEY = 'tmp/exports/usr_1/exp_1.json';

function job(over: { attemptsMade?: number; attempts?: number; data?: unknown } = {}): Job {
  return {
    name: 'user:export',
    attemptsMade: over.attemptsMade ?? 0,
    opts: { attempts: over.attempts ?? 3 },
    data: over.data ?? { data: { exportId: 'exp_1' } },
  } as unknown as Job;
}

describe('UserExportHandler', () => {
  const dataExport = { findUnique: vi.fn(), updateMany: vi.fn() };
  const assembler = { assemble: vi.fn() };
  const storage = { putJson: vi.fn(), deleteObject: vi.fn() };
  let handler: UserExportHandler;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: new Date('2026-10-23T08:00:00.000Z') });
    dataExport.findUnique.mockResolvedValue({
      id: 'exp_1',
      userId: 'usr_1',
      status: 'PENDING',
      user: { isActive: true },
    });
    dataExport.updateMany.mockResolvedValue({ count: 1 });
    assembler.assemble.mockResolvedValue({ json: '{"ok":true}', sizeBytes: 11 });
    storage.putJson.mockResolvedValue(undefined);
    storage.deleteObject.mockResolvedValue(undefined);
    handler = new UserExportHandler({ dataExport } as never, assembler as never, storage as never);
  });

  it('handles the user:export job type', () => {
    expect(handler.jobType).toBe('user:export');
  });

  it('writes the file under the user own folder, then marks the export ready for 7 days', async () => {
    const result = await handler.handle(job());

    expect(assembler.assemble).toHaveBeenCalledWith('usr_1', new Date());
    expect(storage.putJson).toHaveBeenCalledWith(KEY, '{"ok":true}');
    const readyAt = new Date();
    expect(dataExport.updateMany).toHaveBeenCalledWith({
      where: { id: 'exp_1', status: 'PENDING' },
      data: {
        status: 'READY',
        objectKey: KEY,
        sizeBytes: 11,
        readyAt,
        expiresAt: new Date(readyAt.getTime() + DATA_EXPORT_TTL_DAYS * 86_400_000),
      },
    });
    expect(storage.putJson.mock.invocationCallOrder[0]).toBeLessThan(
      dataExport.updateMany.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result).toEqual({ exportId: 'exp_1', outcome: 'ready', sizeBytes: 11 });
  });

  it('takes the account from the export row, never from the job payload', async () => {
    await handler.handle(job({ data: { userId: 'usr_EVIL', data: { exportId: 'exp_1' } } }));
    expect(assembler.assemble).toHaveBeenCalledWith('usr_1', expect.any(Date));
    expect(storage.putJson).toHaveBeenCalledWith(KEY, expect.any(String));
  });

  it.each(['READY', 'FAILED'])(
    'leaves a %s export alone (terminal states are immutable)',
    async (status) => {
      dataExport.findUnique.mockResolvedValueOnce({
        id: 'exp_1',
        userId: 'usr_1',
        status,
        user: { isActive: true },
      });

      await expect(handler.handle(job())).resolves.toMatchObject({ outcome: 'skipped' });
      expect(assembler.assemble).not.toHaveBeenCalled();
      expect(storage.putJson).not.toHaveBeenCalled();
      expect(dataExport.updateMany).not.toHaveBeenCalled();
    },
  );

  it('ignores an export that no longer exists (the account was purged)', async () => {
    dataExport.findUnique.mockResolvedValueOnce(null);
    await expect(handler.handle(job())).resolves.toMatchObject({ outcome: 'skipped' });
    expect(storage.putJson).not.toHaveBeenCalled();
  });

  it('writes nothing for an account that asked to be deleted, and fails the export', async () => {
    dataExport.findUnique.mockResolvedValueOnce({
      id: 'exp_1',
      userId: 'usr_1',
      status: 'PENDING',
      user: { isActive: false },
    });

    await expect(handler.handle(job())).resolves.toMatchObject({ outcome: 'skipped' });
    expect(storage.putJson).not.toHaveBeenCalled();
    expect(dataExport.updateMany).toHaveBeenCalledWith({
      where: { id: 'exp_1', status: 'PENDING' },
      data: { status: 'FAILED', errorCode: 'ACCOUNT_INACTIVE' },
    });
  });

  it('removes the file it just wrote when the export was failed in the meantime', async () => {
    dataExport.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(handler.handle(job())).resolves.toMatchObject({ outcome: 'skipped' });
    expect(storage.deleteObject).toHaveBeenCalledWith(KEY);
  });

  it('keeps the export pending and retries when a non-final attempt fails', async () => {
    storage.putJson.mockRejectedValueOnce(new Error('R2 unreachable'));

    await expect(handler.handle(job({ attemptsMade: 0, attempts: 3 }))).rejects.toThrow(
      'R2 unreachable',
    );
    expect(dataExport.updateMany).not.toHaveBeenCalled();
  });

  it('fails the export, and deletes any file, when the final attempt fails', async () => {
    storage.putJson.mockRejectedValueOnce(new Error('R2 unreachable'));

    await expect(handler.handle(job({ attemptsMade: 2, attempts: 3 }))).rejects.toThrow(
      'R2 unreachable',
    );
    expect(dataExport.updateMany).toHaveBeenCalledWith({
      where: { id: 'exp_1', status: 'PENDING' },
      data: { status: 'FAILED', errorCode: 'EXPORT_FAILED' },
    });
    expect(storage.deleteObject).toHaveBeenCalledWith(KEY);
  });

  it('still reports the original error when cleanup also fails', async () => {
    assembler.assemble.mockRejectedValueOnce(new Error('assemble broke'));
    dataExport.updateMany.mockRejectedValueOnce(new Error('db down'));
    storage.deleteObject.mockRejectedValueOnce(new Error('r2 down'));

    await expect(handler.handle(job({ attemptsMade: 2, attempts: 3 }))).rejects.toThrow(
      'assemble broke',
    );
  });

  it('does not retry a job with a malformed payload', async () => {
    await expect(handler.handle(job({ data: { data: {} } }))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(dataExport.findUnique).not.toHaveBeenCalled();
  });
});
