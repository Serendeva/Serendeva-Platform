import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarResultHandler } from '../avatar-result.handler';

function makeResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    meshKey: 'users/usr_1/avatar/avt_1/model.glb',
    thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
    polyCount: 15000,
    fileSizeBytes: 2400000,
    photosDeleted: true,
    ...overrides,
  };
}

function makeTx() {
  return {
    avatar: {
      updateMany: vi.fn(
        async (_args: { where: { id: string }; data: Record<string, unknown> }) => ({
          count: 1,
        }),
      ),
    },
  };
}

describe('AvatarResultHandler', () => {
  let jobResults: { register: ReturnType<typeof vi.fn> };
  let handler: AvatarResultHandler;

  beforeEach(() => {
    jobResults = { register: vi.fn() };
    handler = new AvatarResultHandler(jobResults as never);
  });

  it('should register itself with JobResultService on module init', () => {
    handler.onModuleInit();
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  it('should apply the result and mark the avatar READY on completion', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'avt_1' },
      makeResult(),
    );

    expect(entityId).toBe('avt_1');
    expect(tx.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'avt_1' },
        data: expect.objectContaining({
          status: 'READY',
          meshKey: 'users/usr_1/avatar/avt_1/model.glb',
          thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
          polyCount: 15000,
          fileSize: 2400000,
        }),
      }),
    );
  });

  it('should keep a previously generated avatar READY (old mesh) when its regeneration job fails', async () => {
    const tx = makeTx();
    await handler.onFailed(
      tx as never,
      { id: 'job_9', userId: 'usr_1', entityId: 'avt_1' },
      { code: 'MESH_GENERATION_FAILED', message: 'no person detected', retryable: false },
    );
    // Only the avatar's CURRENT job may settle it, and only while it is still GENERATING.
    expect(tx.avatar.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'avt_1',
        status: 'GENERATING',
        OR: [{ jobId: null }, { jobId: 'job_9' }],
        meshKey: { not: null },
      },
      data: {
        status: 'READY',
        errorMessage: 'no person detected',
        processedAt: expect.any(Date),
      },
    });
    expect(tx.avatar.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'avt_1',
        status: 'GENERATING',
        OR: [{ jobId: null }, { jobId: 'job_9' }],
        meshKey: null,
      },
      data: { status: 'FAILED', errorMessage: 'no person detected' },
    });
  });

  it('should mark the avatar FAILED with the error message on onFailed', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onFailed(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'avt_1' },
      { code: 'MESH_GENERATION_FAILED', message: 'no person detected', retryable: false },
    );

    expect(entityId).toBe('avt_1');
    expect(tx.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'FAILED', errorMessage: 'no person detected' } }),
    );
  });

  it('does not throw when the underlying avatar row no longer exists (deleted mid-flight)', async () => {
    const tx = makeTx();
    tx.avatar.updateMany.mockResolvedValueOnce({ count: 0 });

    const { entityId } = await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'avt_1' },
      makeResult(),
    );

    expect(entityId).toBe('avt_1');
    expect(tx.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'avt_1' } }),
    );
  });

  it('should throw if the ProcessingJob has no entityId', async () => {
    const tx = makeTx();
    await expect(
      handler.onCompleted(
        tx as never,
        { id: 'job_1', userId: 'usr_1', entityId: null },
        makeResult(),
      ),
    ).rejects.toThrow('missing entityId');
  });
});
