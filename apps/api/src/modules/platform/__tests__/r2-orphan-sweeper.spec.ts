import { beforeEach, describe, expect, it, vi } from 'vitest';
import { R2OrphanSweeper } from '../r2-orphan-sweeper.service';

const NOW = new Date('2026-10-22T12:00:00.000Z');
const OLD = new Date(NOW.getTime() - 25 * 3_600_000);
const FRESH = new Date(NOW.getTime() - 1 * 3_600_000);

interface Row {
  [field: string]: string | null;
}

/** An in-memory bucket: listing is paginated and deletes remove the object, nothing else is faked. */
function makeStorage(objects: Array<{ key: string; lastModified?: Date }>, pageSize = 3) {
  const store = new Map(objects.map((o) => [o.key, o]));
  return {
    store,
    listObjects: vi.fn(async function* (prefix: string) {
      const all = [...store.values()].filter((o) => o.key.startsWith(prefix));
      for (let i = 0; i < all.length; i += pageSize) {
        yield all.slice(i, i + pageSize).map((o) => ({ key: o.key, lastModified: o.lastModified }));
      }
    }),
    deleteObjects: vi.fn(async (keys: readonly string[]) => {
      for (const key of keys) store.delete(key);
      return keys.length;
    }),
  };
}

function makeDb() {
  const db = {
    garments: [] as Row[],
    assets3d: [] as Row[],
    avatars: [] as Row[],
    outfits: [] as Row[],
    renders: [] as Row[],
    activeJobs: [] as string[],
  };
  const inList =
    (where: { id?: { in: string[] } } | undefined, field = 'id') =>
    (row: Row) =>
      where?.id?.in.includes(row[field] ?? '') ?? false;
  const prisma = {
    garment: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        db.garments.filter(inList(where)),
      ),
    },
    garment3DAsset: {
      findMany: vi.fn(async ({ where }: { where: { garmentId: { in: string[] } } }) =>
        db.assets3d.filter((r) => where.garmentId.in.includes(r.garmentId ?? '')),
      ),
    },
    avatar: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        db.avatars.filter(inList(where)),
      ),
    },
    outfit: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        db.outfits.filter(inList(where)),
      ),
    },
    tryOnRender: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { OR: Array<{ userId: string; outfitId: { in: string[] } }> };
        }) =>
          db.renders.filter((r) =>
            where.OR.some((c) => c.userId === r.userId && c.outfitId.in.includes(r.outfitId ?? '')),
          ),
      ),
    },
    processingJob: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        db.activeJobs.filter((id) => where.id.in.includes(id)).map((id) => ({ id })),
      ),
    },
  };
  return { db, prisma };
}

const garment = (id: string, userId: string, extra: Row = {}): Row => ({
  id,
  userId,
  status: 'READY',
  originalImageKey: `users/${userId}/garments/${id}/original.jpg`,
  processedImageKey: `users/${userId}/garments/${id}/processed.png`,
  thumbnailKey: `users/${userId}/garments/${id}/thumb.webp`,
  ...extra,
});

describe('R2OrphanSweeper', () => {
  let storage: ReturnType<typeof makeStorage>;
  let h: ReturnType<typeof makeDb>;
  let sweeper: R2OrphanSweeper;
  const setup = (objects: Array<{ key: string; lastModified?: Date }>, mode = 'delete'): void => {
    storage = makeStorage(objects);
    const config = { get: vi.fn(() => mode) };
    sweeper = new R2OrphanSweeper(h.prisma as never, storage as never, config as never);
  };
  const remaining = (): string[] => [...storage.store.keys()].sort();

  beforeEach(() => {
    h = makeDb();
  });

  it('keeps every file a row points at and deletes an old file no row points at', async () => {
    h.db.garments.push(garment('g1', 'u1'));
    setup([
      { key: 'users/u1/garments/g1/original.jpg', lastModified: OLD },
      { key: 'users/u1/garments/g1/processed.png', lastModified: OLD },
      { key: 'users/u1/garments/g1/thumb.webp', lastModified: OLD },
      { key: 'users/u1/garments/g1/old-processed.png', lastModified: OLD },
    ]);
    const result = await sweeper.sweep(NOW);
    expect(remaining()).toEqual([
      'users/u1/garments/g1/original.jpg',
      'users/u1/garments/g1/processed.png',
      'users/u1/garments/g1/thumb.webp',
    ]);
    expect(result).toMatchObject({ orphansDeleted: 1, scanned: 4, capped: false });
  });

  it('keeps files younger than 24 hours and files whose age is unknown, even with no row', async () => {
    setup([
      { key: 'users/u1/garments/gone/original.jpg', lastModified: FRESH },
      { key: 'users/u1/garments/gone/processed.png' },
    ]);
    await sweeper.sweep(NOW);
    expect(remaining()).toHaveLength(2);
    expect(storage.deleteObjects).not.toHaveBeenCalled();
  });

  it('deletes every old file of a garment whose row is gone', async () => {
    h.db.garments.push(garment('g1', 'u1'));
    setup([
      { key: 'users/u1/garments/g1/original.jpg', lastModified: OLD },
      { key: 'users/u1/garments/gone/original.jpg', lastModified: OLD },
      { key: 'users/u1/garments/gone/model.glb', lastModified: OLD },
    ]);
    await sweeper.sweep(NOW);
    expect(remaining()).toEqual(['users/u1/garments/g1/original.jpg']);
  });

  it.each(['UPLOADING', 'PROCESSING'])(
    'leaves a whole garment folder alone while the garment is %s',
    async (status) => {
      h.db.garments.push(
        garment('g1', 'u1', { status, originalImageKey: '', processedImageKey: null }),
      );
      setup([
        { key: 'users/u1/garments/g1/original.jpg', lastModified: OLD },
        { key: 'users/u1/garments/g1/processed.png', lastModified: OLD },
      ]);
      await sweeper.sweep(NOW);
      expect(remaining()).toHaveLength(2);
    },
  );

  it("does not let another user's row protect a key that carries a different owner", async () => {
    h.db.garments.push(garment('g1', 'u1', { status: 'PROCESSING' }));
    setup([
      { key: 'users/u1/garments/g1/original.jpg', lastModified: OLD },
      { key: 'users/u2/garments/g1/original.jpg', lastModified: OLD },
    ]);
    await sweeper.sweep(NOW);
    expect(remaining()).toEqual(['users/u1/garments/g1/original.jpg']);
  });

  it('keeps 3D asset files and the avatar files its row names; protects a building avatar', async () => {
    h.db.garments.push(garment('g1', 'u1'));
    h.db.assets3d.push({
      garmentId: 'g1',
      meshKey: 'users/u1/garments/g1/model.glb',
      textureKey: 'users/u1/garments/g1/texture.jpg',
      thumbnailKey: null,
    });
    h.db.avatars.push(
      {
        id: 'a1',
        userId: 'u1',
        status: 'READY',
        meshKey: 'users/u1/avatar/a1/model.glb',
        thumbnailKey: 'users/u1/avatar/a1/thumb.webp',
      },
      { id: 'a2', userId: 'u2', status: 'GENERATING', meshKey: null, thumbnailKey: null },
    );
    setup([
      { key: 'users/u1/garments/g1/model.glb', lastModified: OLD },
      { key: 'users/u1/garments/g1/texture.jpg', lastModified: OLD },
      { key: 'users/u1/avatar/a1/model.glb', lastModified: OLD },
      { key: 'users/u1/avatar/a1/thumb.webp', lastModified: OLD },
      { key: 'users/u1/avatar/a1/stale.glb', lastModified: OLD },
      { key: 'users/u2/avatar/a2/model.glb', lastModified: OLD },
    ]);
    await sweeper.sweep(NOW);
    expect(remaining()).not.toContain('users/u1/avatar/a1/stale.glb');
    expect(remaining()).toHaveLength(5);
  });

  it('keeps the outfit preview and the current try-on render, deletes a superseded render and one of a deleted outfit', async () => {
    h.db.outfits.push({ id: 'o1', previewKey: 'users/u1/outfits/o1/preview.webp' });
    h.db.renders.push({
      userId: 'u1',
      outfitId: 'o1',
      previewKey: 'users/u1/outfits/o1/try-on/j2/preview.webp',
      sceneKey: 'users/u1/outfits/o1/try-on/j2/scene.glb',
      thumbnailKey: null,
    });
    setup([
      { key: 'users/u1/outfits/o1/preview.webp', lastModified: OLD },
      { key: 'users/u1/outfits/o1/try-on/j2/preview.webp', lastModified: OLD },
      { key: 'users/u1/outfits/o1/try-on/j2/scene.glb', lastModified: OLD },
      { key: 'users/u1/outfits/o1/try-on/j1/preview.webp', lastModified: OLD },
      { key: 'users/u1/outfits/o9/try-on/j9/preview.webp', lastModified: OLD },
    ]);
    await sweeper.sweep(NOW);
    expect(remaining()).toEqual([
      'users/u1/outfits/o1/preview.webp',
      'users/u1/outfits/o1/try-on/j2/preview.webp',
      'users/u1/outfits/o1/try-on/j2/scene.glb',
    ]);
  });

  it('leaves a try-on folder alone while its job is still queued or running', async () => {
    h.db.outfits.push({ id: 'o1', previewKey: null });
    h.db.activeJobs.push('j1');
    setup([{ key: 'users/u1/outfits/o1/try-on/j1/preview.webp', lastModified: OLD }]);
    await sweeper.sweep(NOW);
    expect(remaining()).toHaveLength(1);
  });

  it('never deletes a key it does not recognise, and reports how many there were', async () => {
    setup([
      { key: 'users/u1/something-new/x/file.png', lastModified: OLD },
      { key: 'users/u1/garments/g1/deep/er/file.png', lastModified: OLD },
    ]);
    const result = await sweeper.sweep(NOW);
    expect(remaining()).toHaveLength(2);
    expect(result.unrecognised).toBe(2);
  });

  it('deletes at most the per-run cap, finishes without failing, and says it stopped early', async () => {
    h.db.garments.push(...Array.from({ length: 10 }, (_, i) => garment(`k${i}`, 'u1')));
    const kept = h.db.garments.flatMap((g) => [`users/u1/garments/${g.id}/original.jpg`]);
    setup([
      ...kept.map((key) => ({ key, lastModified: OLD })),
      ...Array.from({ length: 6 }, (_, i) => ({
        key: `users/u1/garments/gone/f${i}.png`,
        lastModified: OLD,
      })),
    ]);
    const result = await sweeper.sweep(NOW, {}, { maxDeletes: 4 });
    expect(result).toMatchObject({ orphansDeleted: 4, capped: true });
    expect(remaining()).toHaveLength(12);
  });

  it('refuses to delete anything when most of what it scanned looks unowned', async () => {
    setup(
      Array.from({ length: 30 }, (_, i) => ({
        key: `users/u1/garments/gone${i}/original.jpg`,
        lastModified: OLD,
      })),
    );
    const err = await sweeper
      .sweep(NOW, {}, { breakerMinSample: 10, breakerMaxRatio: 0.5 })
      .catch((e: unknown) => e);
    expect((err as Error).message).toMatch(/30 of 30/);
    expect((err as Error).message).not.toContain('users/');
    expect(storage.deleteObjects).not.toHaveBeenCalled();
  });

  it('does not trip the breaker on a sample too small to mean anything', async () => {
    setup([{ key: 'users/u1/garments/gone/original.jpg', lastModified: OLD }]);
    await expect(sweeper.sweep(NOW, {}, { breakerMinSample: 10 })).resolves.toMatchObject({
      orphansDeleted: 1,
    });
  });

  it('checks again just before deleting, so a file that gained an owner meanwhile is kept', async () => {
    h.db.garments.push(garment('g1', 'u1'));
    setup([
      { key: 'users/u1/garments/g1/original.jpg', lastModified: OLD },
      { key: 'users/u1/garments/g1/late.png', lastModified: OLD },
    ]);
    // The row is updated to point at late.png after the first look but before the delete.
    let looks = 0;
    h.prisma.garment.findMany.mockImplementation(async () => {
      looks += 1;
      const row = h.db.garments[0];
      if (!row) return [];
      return [looks === 1 ? row : { ...row, processedImageKey: 'users/u1/garments/g1/late.png' }];
    });
    await sweeper.sweep(NOW);
    expect(remaining()).toContain('users/u1/garments/g1/late.png');
  });

  it('limits the walk to the given accounts, and refuses an odd id', async () => {
    setup([
      { key: 'users/u1/garments/gone/a.png', lastModified: OLD },
      { key: 'users/u2/garments/gone/a.png', lastModified: OLD },
    ]);
    await sweeper.sweep(NOW, { userIds: ['u1'] });
    expect(storage.listObjects).toHaveBeenCalledTimes(1);
    expect(storage.listObjects).toHaveBeenCalledWith('users/u1/');
    expect(remaining()).toEqual(['users/u2/garments/gone/a.png']);
    await expect(sweeper.sweep(NOW, { userIds: ['../x'] })).rejects.toThrow();
  });

  it('counts an exact hit of the cap as complete, not as stopped early', async () => {
    setup(
      Array.from({ length: 3 }, (_, i) => ({
        key: `users/u1/garments/gone/f${i}.png`,
        lastModified: OLD,
      })),
    );
    const result = await sweeper.sweep(NOW, {}, { maxDeletes: 3, breakerMinSample: 100 });
    expect(result).toMatchObject({ orphansDeleted: 3, capped: false });
  });

  it('still applies the breaker when the cap cut the walk short', async () => {
    setup(
      Array.from({ length: 30 }, (_, i) => ({
        key: `users/u1/garments/gone${i}/original.jpg`,
        lastModified: OLD,
      })),
    );
    await expect(
      sweeper.sweep(NOW, {}, { maxDeletes: 4, breakerMinSample: 5, breakerMaxRatio: 0.5 }),
    ).rejects.toThrow(/refused/);
    expect(storage.deleteObjects).not.toHaveBeenCalled();
  });

  it('trips the breaker at exactly the minimum sample, not only above it', async () => {
    setup(
      Array.from({ length: 10 }, (_, i) => ({
        key: `users/u1/garments/gone${i}/original.jpg`,
        lastModified: OLD,
      })),
    );
    await expect(sweeper.sweep(NOW, {}, { breakerMinSample: 10 })).rejects.toThrow(/refused/);
  });

  it('only treats a try-on job as active while it is queued or running', async () => {
    h.db.outfits.push({ id: 'o1', previewKey: null });
    setup([{ key: 'users/u1/outfits/o1/try-on/j1/preview.webp', lastModified: OLD }]);
    await sweeper.sweep(NOW);
    expect(h.prisma.processingJob.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['j1'] }, status: { in: ['QUEUED', 'PROCESSING'] } },
      }),
    );
  });

  describe('mode', () => {
    const orphanKeys = [
      { key: 'users/u1/garments/gone/a.png', lastModified: OLD },
      { key: 'users/u1/garments/gone/b.png', lastModified: OLD },
    ];

    it('dry-run walks and judges everything but deletes nothing, and says how many it would delete', async () => {
      setup(orphanKeys, 'dry-run');
      const result = await sweeper.sweep(NOW, {}, { breakerMinSample: 100 });
      expect(result).toMatchObject({ mode: 'dry-run', orphansFound: 2, orphansDeleted: 0 });
      expect(storage.deleteObjects).not.toHaveBeenCalled();
    });

    it('off does not even list the bucket', async () => {
      setup(orphanKeys, 'off');
      const result = await sweeper.sweep(NOW);
      expect(result).toMatchObject({ mode: 'off', scanned: 0, orphansDeleted: 0 });
      expect(storage.listObjects).not.toHaveBeenCalled();
    });

    it('anything unrecognised falls back to dry-run, the mode that cannot lose data', async () => {
      setup(orphanKeys, 'yes please');
      const result = await sweeper.sweep(NOW, {}, { breakerMinSample: 100 });
      expect(result.mode).toBe('dry-run');
      expect(storage.deleteObjects).not.toHaveBeenCalled();
    });

    it('delete removes them', async () => {
      setup(orphanKeys, 'delete');
      const result = await sweeper.sweep(NOW, {}, { breakerMinSample: 100 });
      expect(result).toMatchObject({ mode: 'delete', orphansFound: 2, orphansDeleted: 2 });
    });
  });
});
