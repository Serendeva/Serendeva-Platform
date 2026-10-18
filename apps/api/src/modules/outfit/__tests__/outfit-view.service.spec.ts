import { describe, expect, it, vi } from 'vitest';
import type { StorageService } from '../../../infrastructure/storage/storage.service';
import { OutfitViewService, type OutfitRow } from '../outfit-view.service';

function row(overrides: Partial<OutfitRow> = {}): OutfitRow {
  return {
    id: 'o_1',
    name: 'Date night',
    occasion: 'PARTY',
    source: 'WARDROBE',
    matchScore: null,
    isSaved: true,
    isGenerated: false,
    previewKey: null,
    createdAt: new Date('2026-10-18T08:00:00.000Z'),
    items: [
      {
        id: 'oi_1',
        category: 'TOP',
        catalogItemId: null,
        garment: {
          id: 'g_1',
          name: 'White shirt',
          status: 'READY',
          thumbnailKey: 'users/u_1/garments/g_1/thumb.webp',
          processedImageKey: 'users/u_1/garments/g_1/processed.webp',
        },
      },
    ],
    ...overrides,
  };
}

function make() {
  const storage = { getSignedUrl: vi.fn(async (key: string) => `https://signed.test/${key}`) };
  return { storage, view: new OutfitViewService(storage as unknown as StorageService) };
}

describe('OutfitViewService', () => {
  it('shapes the outfit with signed garment URLs and ISO dates', async () => {
    const { view } = make();
    const out = await view.toResponse(row());
    expect(out).toMatchObject({
      id: 'o_1',
      name: 'Date night',
      occasion: 'PARTY',
      source: 'WARDROBE',
      isSaved: true,
      isGenerated: false,
      previewUrl: null,
      createdAt: '2026-10-18T08:00:00.000Z',
    });
    expect(out.items[0]).toEqual({
      id: 'oi_1',
      category: 'TOP',
      catalogItemId: null,
      garment: {
        id: 'g_1',
        name: 'White shirt',
        status: 'READY',
        thumbnailUrl: 'https://signed.test/users/u_1/garments/g_1/thumb.webp',
        processedImageUrl: 'https://signed.test/users/u_1/garments/g_1/processed.webp',
      },
    });
  });

  it('signs the outfit preview when one exists', async () => {
    const { view } = make();
    const out = await view.toResponse(row({ previewKey: 'users/u_1/outfits/o_1/preview.webp' }));
    expect(out.previewUrl).toBe('https://signed.test/users/u_1/outfits/o_1/preview.webp');
  });

  it('keeps null image keys null (garment still processing) without signing', async () => {
    const { view, storage } = make();
    const out = await view.toResponse(
      row({
        items: [
          {
            id: 'oi_1',
            category: 'TOP',
            catalogItemId: null,
            garment: {
              id: 'g_1',
              name: null,
              status: 'PROCESSING',
              thumbnailKey: null,
              processedImageKey: null,
            },
          },
        ],
      }),
    );
    expect(out.items[0]?.garment).toMatchObject({ thumbnailUrl: null, processedImageUrl: null });
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it('shows a catalog-backed item by its catalog id only', async () => {
    const { view } = make();
    const out = await view.toResponse(
      row({ items: [{ id: 'oi_2', category: 'OUTERWEAR', catalogItemId: 'c_1', garment: null }] }),
    );
    expect(out.items[0]).toEqual({
      id: 'oi_2',
      category: 'OUTERWEAR',
      catalogItemId: 'c_1',
      garment: null,
    });
  });

  it('returns an outfit with no items (all its garments were deleted)', async () => {
    const { view } = make();
    expect((await view.toResponse(row({ items: [] }))).items).toEqual([]);
  });

  it('never exposes raw R2 keys or the owner', async () => {
    const { view } = make();
    const body = JSON.stringify(
      await view.toResponse(row({ previewKey: 'users/u_1/outfits/o_1/p.webp' })),
    );
    expect(body).not.toMatch(/"(thumbnailKey|processedImageKey|previewKey|userId)"/);
  });
});
