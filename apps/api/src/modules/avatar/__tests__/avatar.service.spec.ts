import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@serendeva/database';
import { AvatarService } from '../avatar.service';
import {
  AvatarGenerationInProgressException,
  AvatarNotFoundException,
  AvatarHeightRequiredException,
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
      // where: { id } (Fix 1's mark-FAILED call, Fix-safe by construction: updateMany
      // matching zero rows -- e.g. a deleted row -- is a no-op, not a throw) and
      // where: { userId, status } (the atomic-claim guard) are both real call shapes this
      // service uses against avatar.updateMany.
      updateMany: vi.fn(
        async (args: {
          where: { userId?: string; id?: string; status?: { not?: string } };
          data: Record<string, unknown>;
        }) => {
          const row = args.where.id
            ? store.get(args.where.id)
            : findByUserId(args.where.userId as string);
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
            { code: 'P2002', clientVersion: '5.20.0', meta: { target: ['userId'] } },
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
      updateMany: vi.fn(async () => ({ count: 1 })),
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
  return { enqueue: vi.fn(async () => {}), removeJob: vi.fn(async () => {}) };
}

/** A saved body-metrics row; override only what a test is about. */
function makeBodyMetrics(overrides: Partial<Record<string, number | null>> = {}) {
  return {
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
    ...overrides,
  };
}

describe('AvatarService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let storage: ReturnType<typeof makeStorage>;
  let workerStorage: ReturnType<typeof makeStorage>;
  let queue: ReturnType<typeof makeQueue>;
  let service: AvatarService;

  beforeEach(() => {
    prisma = makePrisma();
    storage = makeStorage();
    workerStorage = makeStorage();
    queue = makeQueue();
    service = new AvatarService(
      prisma as never,
      storage as never,
      workerStorage as never,
      queue as never,
    );
  });

  it("stages body photos in the worker's bucket and never in the assets bucket", async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: makeFile('side.jpg'), heightCm: 170 },
      'trace_1',
    );

    expect(workerStorage.uploadSanitized).toHaveBeenCalledTimes(2);
    expect(storage.uploadSanitized).not.toHaveBeenCalled();
  });

  it('creates an avatar from an uploaded front photo', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);

    const avatar = await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined, heightCm: 170 },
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
    expect(workerStorage.uploadSanitized).toHaveBeenCalledWith(
      expect.objectContaining({ originalname: 'front.jpg' }),
      'tmp/body-photos/usr_1/job_1/front',
    );
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      'trace_1',
      'usr_1',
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

    expect(workerStorage.uploadSanitized).not.toHaveBeenCalled();
    expect(queue.enqueue).toHaveBeenCalledWith(
      'avatar',
      'avatar:generate',
      'job_1',
      'trace_1',
      'usr_1',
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

  describe('the height the photo flow needs (contract 1.3.0, N4)', () => {
    it('refuses a photo request that states no height and has none on file, before anything is made', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(null);

      const error = await service
        .createOrRegenerate(
          'usr_1',
          { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
          'trace_1',
        )
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AvatarHeightRequiredException);
      expect((error as AvatarHeightRequiredException).getStatus()).toBe(400);
      expect(prisma.avatar.updateMany).not.toHaveBeenCalled();
      expect(prisma.avatar.create).not.toHaveBeenCalled();
      expect(workerStorage.uploadSanitized).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('sends the stated height to the worker as declaredHeightCm', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(null);

      await service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined, heightCm: 172.5 },
        'trace_1',
      );

      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:generate',
        'job_1',
        'trace_1',
        'usr_1',
        expect.objectContaining({ declaredHeightCm: 172.5 }),
      );
    });

    it('falls back to the height saved in the body metrics when the request states none', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(makeBodyMetrics({ height: 175.5 }));

      await service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined },
        'trace_1',
      );

      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:generate',
        'job_1',
        'trace_1',
        'usr_1',
        expect.objectContaining({ declaredHeightCm: 175.5 }),
      );
    });

    it('prefers the height in the request over the saved one', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(makeBodyMetrics({ height: 175.5 }));

      await service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined, heightCm: 168 },
        'trace_1',
      );

      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:generate',
        'job_1',
        'trace_1',
        'usr_1',
        expect.objectContaining({ declaredHeightCm: 168 }),
      );
    });

    it('does not ask for a height when no photo is sent: the saved measurements carry it', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(makeBodyMetrics({ height: 175.5 }));

      await service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: undefined },
        'trace_1',
      );

      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:generate',
        'job_1',
        'trace_1',
        'usr_1',
        expect.objectContaining({ declaredHeightCm: 175.5, bodyPhotoKeys: null }),
      );
    });

    it('sends null when no photo is sent and no height is saved', async () => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(makeBodyMetrics({ height: null }));

      await service.createOrRegenerate(
        'usr_1',
        { frontPhoto: undefined, sidePhoto: undefined },
        'trace_1',
      );

      expect(queue.enqueue).toHaveBeenCalledWith(
        'avatar',
        'avatar:generate',
        'job_1',
        'trace_1',
        'usr_1',
        expect.objectContaining({ declaredHeightCm: null }),
      );
    });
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
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarGenerationInProgressException);
    // The atomic claim itself is what rejects it -- not a stale create() call.
    expect(prisma.avatar.create).not.toHaveBeenCalled();
  });

  // Important finding #3: a concurrent create() for the same userId (both requests
  // observed "no row exists yet") must lose to Prisma's unique-constraint violation and
  // surface as the same 409, not an unhandled 500.
  //
  // meta.target is included explicitly (not just code: 'P2002') to exercise the narrowed
  // check from the P2002-broadness fix: the check now confirms the violated constraint is
  // specifically `userId`, not just any P2002 -- this test asserts the still-legitimate
  // case (userId is in fact the violated constraint) still throws the 409.
  it('rejects with 409 when a concurrent create() loses the unique-constraint race on userId', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.avatar.create.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`userId`)',
        { code: 'P2002', clientVersion: '5.20.0', meta: { target: ['userId'] } },
      );
    });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarGenerationInProgressException);
  });

  // P2002-broadness fix: a P2002 whose violated constraint is NOT userId (e.g. a
  // hypothetical future second unique column) must not be misclassified as "someone else
  // is generating" -- it should propagate as the original, unrelated error.
  it('rethrows a P2002 whose violated constraint is not userId, rather than misclassifying it as a generation race', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.avatar.create.mockImplementationOnce(async () => {
      throw new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`someOtherColumn`)',
        { code: 'P2002', clientVersion: '5.20.0', meta: { target: ['someOtherColumn'] } },
      );
    });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it('keeps a previously generated avatar usable (READY, old mesh) when a regeneration attempt fails mid-sequence', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    workerStorage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('R2 unreachable');

    // The restore targets only avatars that already have a mesh and are still mid-attempt...
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ status: 'GENERATING', meshKey: { not: null } }),
      data: {
        status: 'READY',
        errorMessage: 'Avatar generation failed. Please try again.',
        processedAt: expect.any(Date),
      },
    });
    // ...and a first-ever attempt (no mesh) still ends FAILED.
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ status: 'GENERATING', meshKey: null }),
      data: { status: 'FAILED', errorMessage: 'Avatar generation failed. Please try again.' },
    });
  });

  it('also fails the job row it created, so no phantom QUEUED job lingers after a rejected upload', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    workerStorage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('R2 unreachable');

    const created = await prisma.processingJob.create.mock.results[0]?.value;
    expect(prisma.processingJob.updateMany).toHaveBeenCalledWith({
      where: { id: created.id, status: { in: ['QUEUED', 'PROCESSING'] } },
      data: expect.objectContaining({ status: 'FAILED', errorCode: 'ATTEMPT_ABORTED' }),
    });
  });

  describe('cleanup after a failed attempt', () => {
    const attempt = (): Promise<unknown> =>
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      );

    beforeEach(() => {
      prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    });

    it("settles only this attempt's own job, or one that has not been recorded yet", async () => {
      workerStorage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));
      await expect(attempt()).rejects.toThrow('R2 unreachable');
      expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ OR: [{ jobId: null }, { jobId: 'job_1' }] }),
        }),
      );
    });

    it('removes a job that may already have reached the queue so the worker never runs it', async () => {
      queue.enqueue.mockRejectedValueOnce(new Error('redis reply timeout'));
      await expect(attempt()).rejects.toThrow('redis reply timeout');
      expect(queue.removeJob).toHaveBeenCalledWith('avatar', 'job_1');
    });

    it('deletes the transient body photos already uploaded for the aborted attempt', async () => {
      queue.enqueue.mockRejectedValueOnce(new Error('redis down'));
      await expect(attempt()).rejects.toThrow('redis down');
      expect(workerStorage.deletePrefix).toHaveBeenCalledWith('tmp/body-photos/usr_1/job_1/');
    });

    it('always rethrows the ORIGINAL error, even when cleanup itself fails, and still tries every step', async () => {
      workerStorage.uploadSanitized.mockRejectedValue(new Error('original failure'));
      // The first updateMany is the claim (must succeed); every later one is cleanup (fails).
      const claim = prisma.avatar.updateMany.getMockImplementation();
      prisma.avatar.updateMany
        .mockImplementationOnce(claim as never)
        .mockRejectedValue(new Error('db down during settle'));
      queue.removeJob.mockRejectedValue(new Error('redis down during remove'));
      workerStorage.deletePrefix.mockRejectedValue(new Error('r2 down during cleanup'));
      await expect(attempt()).rejects.toThrow('original failure');
      expect(prisma.processingJob.updateMany).toHaveBeenCalled();
      expect(queue.removeJob).toHaveBeenCalled();
      expect(workerStorage.deletePrefix).toHaveBeenCalled();
    });
  });

  it('clears the previous job reference when a new attempt claims the avatar', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    await service.createOrRegenerate(
      'usr_1',
      { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
      'trace_1',
    );
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'usr_1', status: { not: 'GENERATING' } },
        data: { status: 'GENERATING', errorMessage: null, jobId: null },
      }),
    );
  });

  it('does not touch any job when the attempt fails before a job was created', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.processingJob.create.mockRejectedValueOnce(new Error('db constraint'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('db constraint');

    expect(prisma.processingJob.updateMany).not.toHaveBeenCalled();
  });

  it('marks the avatar FAILED and rethrows if upload fails mid-sequence', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    workerStorage.uploadSanitized.mockRejectedValue(new Error('R2 unreachable'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('R2 unreachable');

    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  // P2025-on-deleted-row fix (mirrors AvatarResultHandler's earlier Critical fix): if the
  // Avatar row is deleted (e.g. a concurrent DELETE /avatar) between the claim and the
  // catch block's mark-FAILED attempt, that mark-FAILED must be a safe no-op (updateMany
  // matching zero rows), not a Prisma P2025 that masks the original error.
  it('rethrows the original error, not a Prisma not-found, when the Avatar row is deleted before the catch block runs', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    workerStorage.uploadSanitized.mockImplementationOnce(async () => {
      // Simulate the row vanishing mid-flight, right before the catch block's mark-FAILED
      // update runs.
      await prisma.avatar.delete({ where: { id: 'avt_1' } });
      throw new Error('R2 unreachable');
    });

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('R2 unreachable');

    // Ending the attempt used updateMany (a safe no-op on the now-deleted row) and did not
    // itself throw an unhandled error.
    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'avt_1', status: 'GENERATING', meshKey: null }),
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
  });

  // claimGenerating's winning-claim re-fetch fix: if the row vanishes in the window
  // between the winning atomic claim (updateMany count 1) and the read-back, that read-back
  // must surface as a clean, handled AvatarNotFoundException, not an uncaught Prisma
  // not-found error / raw 500.
  it('throws AvatarNotFoundException if the Avatar row vanishes between the winning claim and the read-back', async () => {
    await prisma.avatar.create({ data: { userId: 'usr_1', status: 'READY' } });
    prisma.avatar.create.mockClear(); // seeding call, not part of the assertion under test
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    // Simulate the row having vanished by the time claimGenerating's read-back runs.
    prisma.avatar.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow(AvatarNotFoundException);
  });

  it('marks the avatar FAILED and rethrows if the ProcessingJob insert itself fails', async () => {
    prisma.bodyMetrics.findUnique.mockResolvedValue(null);
    prisma.processingJob.create.mockRejectedValue(new Error('DB constraint violation'));

    await expect(
      service.createOrRegenerate(
        'usr_1',
        { frontPhoto: makeFile('f.jpg'), sidePhoto: undefined, heightCm: 170 },
        'trace_1',
      ),
    ).rejects.toThrow('DB constraint violation');

    expect(prisma.avatar.updateMany).toHaveBeenCalledWith(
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
      { frontPhoto: makeFile('front.jpg'), sidePhoto: undefined, heightCm: 170 },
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
