import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BodyPhotoCleanupListener } from '../body-detect/body-photo-cleanup.listener';

function makeListener() {
  const prisma = {
    processingJob: {
      findFirst: vi.fn(async (_args: unknown): Promise<{ id: string } | null> => ({ id: 'job_1' })),
    },
  };
  // Body photos are staged in the AI worker's bucket, so that is the bucket this listener cleans.
  const workerStorage = { deletePrefix: vi.fn(async (_prefix: string) => 3) };
  const listener = new BodyPhotoCleanupListener(prisma as never, workerStorage as never);
  return { prisma, workerStorage, listener };
}

describe('BodyPhotoCleanupListener', () => {
  let deps: ReturnType<typeof makeListener>;
  beforeEach(() => {
    deps = makeListener();
  });

  it("deletes the scan's photo folder when a body:measure job ends", async () => {
    await deps.listener.onJobEnded({ jobId: 'job_1', userId: 'usr_1' });
    expect(deps.prisma.processingJob.findFirst).toHaveBeenCalledWith({
      where: { id: 'job_1', userId: 'usr_1', type: 'body:measure' },
      select: { id: true },
    });
    expect(deps.workerStorage.deletePrefix).toHaveBeenCalledWith('tmp/body-photos/usr_1/job_1/');
  });

  it("leaves other job types and other users' jobs alone", async () => {
    deps.prisma.processingJob.findFirst.mockResolvedValueOnce(null);
    await deps.listener.onJobEnded({ jobId: 'job_1', userId: 'usr_1' });
    expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });

  it('swallows a storage failure (the nightly sweep retries) instead of throwing', async () => {
    deps.workerStorage.deletePrefix.mockRejectedValueOnce(new Error('r2 down'));
    await expect(
      deps.listener.onJobEnded({ jobId: 'job_1', userId: 'usr_1' }),
    ).resolves.toBeUndefined();
  });

  it('refuses to build a delete-by-prefix from an odd id, so a short prefix cannot wipe other photos', async () => {
    await deps.listener.onJobEnded({ jobId: '../', userId: 'usr_1' });
    expect(deps.workerStorage.deletePrefix).not.toHaveBeenCalled();
  });
});
