import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import { AvatarService } from '../avatar.service';
import {
  AvatarGenerationInProgressException,
  AvatarNotFoundException,
} from '../exceptions/avatar.exceptions';

function makeFile(name: string): Express.Multer.File {
  return { originalname: name, buffer: Buffer.from('x') } as Express.Multer.File;
}

function makePrisma() {
  // A stateful fake keyed by avatar id, mirroring real Prisma/Postgres semantics for the
  // atomic-claim guard (Critical/Important finding #3): `updateMany` only affects a row
  // whose status satisfies the where-clause, `create` enforces the userId unique
  // constraint by throwing a P2002-shaped error on a duplicate, and `update`/
  // `findUniqueOrThrow` read back whatever the prior call actually wrote -- exactly like
  // real Prisma, so assertions against createOrRegenerate's *return value* stay honest.
  const store = new Map<string, Record<string, unknown>>();
  let nextId = 1;
  const findByUserId = (userId: string): Record<string, unknown> | undefined =>
    [...store.values()].find((a) => a.userId === userId);

  return {
    avatar: {
      findUnique: vi.fn(async (args: { where: { userId?: string; id?: string } }) => {
        if (args.where.id) return store.get(args.where.id) ?? null;
        return findByUserId(args.where.userId as string) ?? null;
      }),
      findUniqueOrThrow: vi.fn(async (args: { where: { userId?: string; id?: string } }) => {
        const row = args.where.id
          ? store.get(args.where.id)
          : findByUserId(args.where.userId as string);
        if (!row) throw new Error('Row not found');
        return row;
      }),
      updateMany: vi.fn(
        async (args: {
          where: { userId: string; status?: { not?: string } };
          data: Record<string, unknown>;
        }) => {
          const row = findByUserId(args.where.userId);
          if (!row) return { count: 0 };
          if (args.where.status?.not && row.status === args.where.status.not) {
            return { count: 0 };
          }
          Object.assign(row, args.data);
          return { count: 1 };
        },
      ),
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        const userId = args.data.userId as string;
        if (findByUserId(userId)) {
          throw new Prisma.PrismaClientKnownRequestError(
            'Unique constraint failed on the fields: (`userId`)',
            { code: 'P2002', clientVersion: '5.20.0' },
          );
        }
        const id = `avt_${nextId++}`;
        const row: Record<string, unknown> = {
          id,
          meshKey: null,
          thumbnailKey: null,
          polyCount: null,
          fileSize: null,
          jobId: null,
          errorMessage: null,
          processedAt: null,
          ...args.data,
        };
        store.set(id, row);
        return row;
      }),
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
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    // Atomic claim, first-ever creation: updateMany finds no row (count 0), falls through
    // to create() -- the "first-ever creation" branch of finding #3's fix.
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'usr_1', status: { not: 'GENERATING' } } }),
    );
    expect(prisma.avatar.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'usr_1', status: 'GENERATING' }),
      }),
    );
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
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.avatar.updateMany).not.toHaveBeenCalled();
    expect(prisma.avatar.create).not.toHaveBeenCalled();
  });

  // Critical finding #1: sidePhoto is purely positional in the bodyPhotoKeys array the
  // worker consumes -- a side-only request must never be silently accepted, with or
  // without an existing BodyMetrics row (which would otherwise let it slip past the
  // input guard entirely).
  it('rejects a sidePhoto-only request when no BodyMetrics exist', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: makeFile('side.jpg') },
        'trace_1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.avatar.updateMany).not.toHaveBeenCalled();
    expect(prisma.avatar.create).not.toHaveBeenCalled();
  });

  it('rejects a sidePhoto-only request even when existing BodyMetrics are on file', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue({
      height: 175.5,
      chest: null,
      waist: null,
      hips: null,
      shoulderWidth: null,
      armLength: null,
      inseam: null,
      neckCirc: null,
      weight: null,
      footLength: null,
      footWidth: null,
    });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: makeFile('side.jpg') },
        'trace_1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.avatar.updateMany).not.toHaveBeenCalled();
    expect(prisma.avatar.create).not.toHaveBeenCalled();
  });

  it('rejects regeneration while an avatar is already GENERATING', async () => {
    await prisma.avatar.create({ data: { userId: 'usr_1', status: 'GENERATING' } });
    prisma.avatar.create.mockClear(); // seeding call, not part of the assertion under test
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarGenerationInProgressException);
    // The atomic claim itself is what rejects it -- not a stale create() call.
    expect(prisma.avatar.create).not.toHaveBeenCalled();
  });

  // Important finding #3: a concurrent create() for the same userId (both requests
  // observed "no row exists yet") must lose to Prisma's unique-constraint violation and
  // surface as the same 409, not an unhandled 500.
  it('rejects with 409 when a concurrent create() loses the unique-constraint race', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.avatar.create.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`userId`)',
        { code: 'P2002', clientVersion: '5.20.0' },
      );
    });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarGenerationInProgressException);
  });

  it('marks the avatar FAILED and rethrows if upload fails mid-sequence', async () => {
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
    // DATA_LIFECYCLE.md §5 -- R2 objects must be gone before the row disappears, not just
    // both eventually called in some order.
    expect(storage.deletePrefix.mock.invocationCallOrder[0]).toBeLessThan(
      prisma.avatar.delete.mock.invocationCallOrder[0],
    );
  });

  it('allows regeneration once the previous attempt is READY or FAILED', async () => {
    await prisma.avatar.create({ data: { userId: 'usr_1', status: 'READY' } });
    prisma.avatar.create.mockClear(); // seeding call, not part of the assertion under test
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
      'trace_1',
    );

    expect(avatar.status).toBe('GENERATING');
    // Atomic claim, regenerate branch: updateMany itself flips the existing non-GENERATING
    // row (count 1) -- create() must never be reached.
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'usr_1', status: { not: 'GENERATING' } },
        data: expect.objectContaining({ status: 'GENERATING' }),
      }),
    );
    expect(prisma.avatar.create).not.toHaveBeenCalled();
    expect(queue.enqueue).toHaveBeenCalled();
  });
});
