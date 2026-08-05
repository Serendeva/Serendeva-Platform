import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AvatarService } from '../avatar.service';
import {
  AvatarGenerationInProgressException,
  AvatarNotFoundException,
} from '../exceptions/avatar.exceptions';

function makeFile(name: string): Express.Multer.File {
  return { originalname: name, buffer: Buffer.from('x') } as Express.Multer.File;
}

function makePrisma() {
  // A tiny stateful fake, not a one-shot stub -- createOrRegenerate calls upsert once and
  // update once per request (jobId, then possibly FAILED in the catch path), and each call
  // must see the *previous* call's result merged in, exactly like real Prisma. A stub that
  // returns only the fields passed to the current call would silently drop `status` on the
  // second write and break any assertion against the method's return value.
  const store = new Map<string, Record<string, unknown>>();
  return {
    avatar: {
      findUnique: vi.fn(),
      upsert: vi.fn(
        async (args: {
          where: { userId: string };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const existing = [...store.values()].find((a) => a.userId === args.where.userId);
          const row = existing
            ? { ...existing, ...args.update }
            : {
                id: 'avt_1',
                userId: args.where.userId,
                meshKey: null,
                thumbnailKey: null,
                polyCount: null,
                fileSize: null,
                jobId: null,
                errorMessage: null,
                processedAt: null,
                ...args.create,
              };
          store.set(row.id as string, row);
          return row;
        },
      ),
      update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const existing = store.get(args.where.id) ?? { id: args.where.id };
        const row = { ...existing, ...args.data };
        store.set(args.where.id, row);
        return row;
      }),
      delete: vi.fn(async (args: { where: { id: string } }) => {
        store.delete(args.where.id);
        return {};
      }),
    },
    bodyMetrics: { findUnique: vi.fn() },
    user: { findUnique: vi.fn(async () => ({ skinTone: '#8D5524' })) },
    processingJob: {
      create: vi.fn(async () => ({ id: 'job_1' })),
      update: vi.fn(async () => ({})),
    },
  };
}

function makeStorage() {
  return {
    uploadSanitized: vi.fn(
      async (_file: Express.Multer.File, keyPrefix: string) => `${keyPrefix}.jpg`,
    ),
    deletePrefix: vi.fn(async () => {}),
    getSignedUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
  };
}

function makeQueue() {
  return { enqueue: vi.fn(async () => {}) };
}

describe('AvatarService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let storage: ReturnType<typeof makeStorage>;
  let queue: ReturnType<typeof makeQueue>;
  let service: AvatarService;

  beforeEach(() => {
    prisma = makePrisma();
    storage = makeStorage();
    queue = makeQueue();
    service = new AvatarService(prisma as never, storage as never, queue as never);
  });

  it('creates an avatar from an uploaded front photo', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    expect(storage.uploadSanitized).toHaveBeenCalledWith(
      expect.objectContaining({ originalname: 'front.jpg' }),
      'tmp/body-photos/usr_1/job_1/front',
    );
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      expect.objectContaining({
        avatarId: 'avt_1',
        measurements: {},
        skinTone: '#8D5524',
        bodyPhotoKeys: ['tmp/body-photos/usr_1/job_1/front.jpg'],
      }),
    );
  });

  it('creates an avatar from existing BodyMetrics with no photos', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue({
      height: 175.5,
      chest: 96.2,
      waist: 82.1,
      hips: 98,
      shoulderWidth: 45.3,
      armLength: 62,
      inseam: 79.5,
      neckCirc: 38,
      weight: 70,
      footLength: null,
      footWidth: null,
    });

    await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: undefined, sidePhoto: undefined },
      'trace_1',
    );

    expect(storage.uploadSanitized).not.toHaveBeenCalled();
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      expect.objectContaining({
        measurements: {
          heightCm: 175.5,
          chestCm: 96.2,
          waistCm: 82.1,
          hipsCm: 98,
          shoulderWidthCm: 45.3,
          armLengthCm: 62,
          inseamCm: 79.5,
          neckCircCm: 38,
        },
        bodyPhotoKeys: null,
      }),
    );
  });

  it('rejects when neither a photo nor existing BodyMetrics is available', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.avatar.upsert).not.toHaveBeenCalled();
  });

  it('rejects regeneration while an avatar is already GENERATING', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', status: 'GENERATING' });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarGenerationInProgressException);
  });

  it('marks the avatar FAILED and rethrows if upload fails mid-sequence', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    storage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow('R2 unreachable');

    expect(prisma.avatar.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('marks the avatar FAILED and rethrows if the ProcessingJob insert itself fails', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.processingJob.create.mockRejectedValue(new Error('DB constraint violation'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow('DB constraint violation');

    expect(prisma.avatar.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('returns the avatar row on getAvatar', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', userId: 'usr_1', status: 'READY' });
    const avatar = await service.getAvatar('usr_1');
    expect(avatar.id).toBe('avt_1');
  });

  it('throws AvatarNotFoundException when no avatar exists', async () => {
    prisma.avatar.findUnique.mockResolvedValue(null);
    await expect(service.getAvatar('usr_1')).rejects.toThrow(AvatarNotFoundException);
  });

  it('deletes the R2 prefix before deleting the row', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', userId: 'usr_1', status: 'READY' });

    await service.deleteAvatar('usr_1');

    expect(storage.deletePrefix).toHaveBeenCalledWith('users/usr_1/avatar/avt_1/');
    expect(prisma.avatar.delete).toHaveBeenCalledWith({ where: { id: 'avt_1' } });
  });

  it('allows regeneration once the previous attempt is READY or FAILED', async () => {
    prisma.avatar.findUnique.mockResolvedValue({ id: 'avt_1', status: 'READY' });
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    expect(queue.enqueue).toHaveBeenCalled();
  });
});
