import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarTryOnResultHandler } from '../avatar-try-on-result.handler';

const JOB = { id: 'job_1', userId: 'u_1', entityId: 'o_1' };

function payload(overrides: Record<string, unknown> = {}) {
  return {
    avatarId: 'a_1',
    avatarMeshKey: 'users/u_1/avatar/a_1/model.glb',
    outfitId: 'o_1',
    items: [
      {
        outfitItemId: 'oi_1',
        garmentId: 'g_1',
        catalogItemId: null,
        category: 'TOP',
        processedImageKey: 'k',
        meshKey: null,
        textureKey: null,
      },
    ],
    options: { output: 'BOTH', pose: 'FRONT_STANDING' },
    ...overrides,
  };
}

function result(overrides: Record<string, unknown> = {}) {
  return {
    avatarId: 'a_1',
    outfitId: 'o_1',
    previewKey: 'users/u_1/outfits/o_1/try-on/job_1/preview.webp',
    sceneKey: 'users/u_1/outfits/o_1/try-on/job_1/scene.glb',
    thumbnailKey: null,
    modelVersion: 'tryon-1',
    fileSizeBytes: 123,
    durationMs: 4000,
    ...overrides,
  };
}

function makeTx(
  opts: {
    record?: { inputHash: string | null; payload: unknown } | null;
    avatarExists?: boolean;
    outfitExists?: boolean;
  } = {},
) {
  return {
    processingJob: {
      findUnique: vi.fn(async (_args: unknown) =>
        opts.record === undefined ? { inputHash: 'hash_1', payload: payload() } : opts.record,
      ),
    },
    avatar: { count: vi.fn(async (_args: unknown) => (opts.avatarExists === false ? 0 : 1)) },
    outfit: { count: vi.fn(async (_args: unknown) => (opts.outfitExists === false ? 0 : 1)) },
    tryOnRender: { upsert: vi.fn(async (_args: unknown) => ({})) },
  };
}

describe('AvatarTryOnResultHandler', () => {
  let jobResults: { register: ReturnType<typeof vi.fn> };
  let storage: { deletePrefix: ReturnType<typeof vi.fn> };
  let handler: AvatarTryOnResultHandler;
  const FOLDER = 'users/u_1/outfits/o_1/try-on/job_1/';

  beforeEach(() => {
    jobResults = { register: vi.fn() };
    storage = { deletePrefix: vi.fn(async () => undefined) };
    handler = new AvatarTryOnResultHandler(jobResults as never, storage as never);
  });

  it('handles avatar:render-try-on and registers itself on module init', () => {
    handler.onModuleInit();
    expect(handler.jobType).toBe('avatar:render-try-on');
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  describe('onCompleted', () => {
    it('caches the render under the hash computed at request time and returns the outfit id', async () => {
      const tx = makeTx();
      const out = await handler.onCompleted(tx as never, JOB, result());

      expect(out).toEqual({ entityId: 'o_1' });
      expect(tx.tryOnRender.upsert).toHaveBeenCalledWith({
        where: {
          userId_outfitId_output_pose: {
            userId: 'u_1',
            outfitId: 'o_1',
            output: 'BOTH',
            pose: 'FRONT_STANDING',
          },
        },
        create: {
          userId: 'u_1',
          outfitId: 'o_1',
          output: 'BOTH',
          pose: 'FRONT_STANDING',
          avatarId: 'a_1',
          contentHash: 'hash_1',
          previewKey: 'users/u_1/outfits/o_1/try-on/job_1/preview.webp',
          sceneKey: 'users/u_1/outfits/o_1/try-on/job_1/scene.glb',
          thumbnailKey: null,
          jobId: 'job_1',
        },
        update: {
          avatarId: 'a_1',
          contentHash: 'hash_1',
          previewKey: 'users/u_1/outfits/o_1/try-on/job_1/preview.webp',
          sceneKey: 'users/u_1/outfits/o_1/try-on/job_1/scene.glb',
          thumbnailKey: null,
          jobId: 'job_1',
        },
      });
    });

    it('checks the avatar and outfit still exist for THIS user before writing', async () => {
      const tx = makeTx();
      await handler.onCompleted(tx as never, JOB, result());
      expect(tx.avatar.count).toHaveBeenCalledWith({ where: { id: 'a_1', userId: 'u_1' } });
      expect(tx.outfit.count).toHaveBeenCalledWith({ where: { id: 'o_1', userId: 'u_1' } });
    });

    it('keys the cache row by the options that were REQUESTED (read from the stored payload)', async () => {
      const tx = makeTx({
        record: {
          inputHash: 'hash_1',
          payload: payload({ options: { output: 'PREVIEW', pose: 'THREE_QUARTER_STANDING' } }),
        },
      });
      await handler.onCompleted(tx as never, JOB, result());
      const arg = tx.tryOnRender.upsert.mock.calls[0]?.[0] as unknown as {
        where: { userId_outfitId_output_pose: Record<string, string> };
      };
      expect(arg.where.userId_outfitId_output_pose).toMatchObject({
        output: 'PREVIEW',
        pose: 'THREE_QUARTER_STANDING',
      });
    });

    describe('render files of a result that can no longer be cached', () => {
      it.each([
        ['the avatar was deleted mid-flight', { avatarExists: false }],
        ['the outfit was deleted mid-flight', { outfitExists: false }],
      ])(
        'deletes the job folder when %s (they would otherwise be orphaned)',
        async (_label, opts) => {
          const tx = makeTx(opts);
          await handler.onCompleted(tx as never, JOB, result());
          expect(storage.deletePrefix).toHaveBeenCalledTimes(1);
          expect(storage.deletePrefix).toHaveBeenCalledWith(FOLDER);
        },
      );

      it('still completes the job if the cleanup itself fails', async () => {
        storage.deletePrefix.mockRejectedValueOnce(new Error('r2 down'));
        const tx = makeTx({ outfitExists: false });
        await expect(handler.onCompleted(tx as never, JOB, result())).resolves.toEqual({
          entityId: 'o_1',
        });
      });

      it.each([
        ['a different avatar was returned', result({ avatarId: 'a_other' }), {}],
        ['keys point outside the folder', result({ previewKey: 'users/u_2/x/preview.webp' }), {}],
        [
          'the stored hash is missing',
          result(),
          { record: { inputHash: null, payload: payload() } },
        ],
      ])(
        'deletes nothing when %s (nothing proves what those files are)',
        async (_label, res, opts) => {
          const tx = makeTx(opts);
          await handler.onCompleted(tx as never, JOB, res);
          expect(storage.deletePrefix).not.toHaveBeenCalled();
        },
      );

      it('deletes nothing for a render that was cached normally', async () => {
        await handler.onCompleted(makeTx() as never, JOB, result());
        expect(storage.deletePrefix).not.toHaveBeenCalled();
      });
    });

    it('is safe to replay: a second delivery upserts the same single row', async () => {
      const tx = makeTx();
      await handler.onCompleted(tx as never, JOB, result());
      await handler.onCompleted(tx as never, JOB, result());
      const keys = tx.tryOnRender.upsert.mock.calls.map((c) => (c[0] as { where: unknown }).where);
      expect(new Set(keys.map((k) => JSON.stringify(k))).size).toBe(1);
    });

    it.each([
      ['the avatar was deleted mid-flight', { avatarExists: false }],
      ['the outfit was deleted mid-flight', { outfitExists: false }],
      ['the stored input hash is missing', { record: { inputHash: null, payload: payload() } }],
      ['the job row is gone', { record: null }],
    ])('writes no cache row and does not throw when %s', async (_label, opts) => {
      const tx = makeTx(opts);
      await expect(handler.onCompleted(tx as never, JOB, result())).resolves.toEqual({
        entityId: 'o_1',
      });
      expect(tx.tryOnRender.upsert).not.toHaveBeenCalled();
    });

    it.each([
      ['a different avatar', result({ avatarId: 'a_other' })],
      ['a different outfit', result({ outfitId: 'o_other' })],
    ])('refuses to cache a result for %s than was requested', async (_label, mismatched) => {
      const tx = makeTx();
      await handler.onCompleted(tx as never, JOB, mismatched);
      expect(tx.tryOnRender.upsert).not.toHaveBeenCalled();
    });

    describe('worker-returned keys must stay inside the job folder', () => {
      const folder = 'users/u_1/outfits/o_1/try-on/job_1/';

      it('accepts a result whose scene/thumbnail are null or inside the folder', async () => {
        const tx = makeTx();
        await handler.onCompleted(
          tx as never,
          JOB,
          result({ sceneKey: null, thumbnailKey: `${folder}thumb.webp` }),
        );
        expect(tx.tryOnRender.upsert).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['previewKey', { previewKey: 'users/u_2/outfits/o_1/try-on/job_1/preview.webp' }],
        ['sceneKey', { sceneKey: 'users/u_1/outfits/o_other/try-on/job_1/scene.glb' }],
        ['thumbnailKey', { thumbnailKey: 'users/u_1/outfits/o_1/try-on/job_other/thumb.webp' }],
        ['a traversal in previewKey', { previewKey: `${folder}../job_2/preview.webp` }],
        [
          'a prefix-lookalike previewKey',
          { previewKey: 'users/u_1/outfits/o_1/try-on/job_10/p.webp' },
        ],
        ['an absolute URL', { previewKey: 'https://evil.example/preview.webp' }],
      ])(
        'refuses to cache %s outside the job folder (still completes the job)',
        async (_label, bad) => {
          const tx = makeTx();
          await expect(handler.onCompleted(tx as never, JOB, result(bad))).resolves.toEqual({
            entityId: 'o_1',
          });
          expect(tx.tryOnRender.upsert).not.toHaveBeenCalled();
        },
      );
    });

    it('writes nothing for a job without an owner', async () => {
      const tx = makeTx();
      await handler.onCompleted(tx as never, { ...JOB, userId: null }, result());
      expect(tx.tryOnRender.upsert).not.toHaveBeenCalled();
    });

    it('lets an invalid worker result propagate so the transaction rolls back', async () => {
      const tx = makeTx();
      // name check, not instanceof: @serendeva/types bundles its own zod instance
      await expect(
        handler.onCompleted(tx as never, JOB, { previewKey: 123 }),
      ).rejects.toMatchObject({ name: 'ZodError' });
    });

    it('throws when the job has no entityId (data-integrity bug upstream)', async () => {
      await expect(
        handler.onCompleted(makeTx() as never, { ...JOB, entityId: null }, result()),
      ).rejects.toThrow(/missing entityId/);
    });
  });

  describe('onFailed', () => {
    it('returns the outfit id and leaves any existing cached render untouched', async () => {
      const tx = makeTx();
      const out = await handler.onFailed(tx as never, JOB, {
        code: 'RENDER_FAILED',
        message: 'x',
        retryable: false,
      });
      expect(out).toEqual({ entityId: 'o_1' });
      expect(tx.tryOnRender.upsert).not.toHaveBeenCalled();
    });

    it('throws when the job has no entityId', async () => {
      await expect(
        handler.onFailed(
          makeTx() as never,
          { ...JOB, entityId: null },
          {
            code: 'c',
            message: 'm',
            retryable: false,
          },
        ),
      ).rejects.toThrow(/missing entityId/);
    });
  });
});
