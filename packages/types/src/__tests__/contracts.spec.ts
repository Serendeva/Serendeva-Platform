import { describe, expect, it } from 'vitest';
import {
  avatarGenerateResultSchema,
  avatarRenderTryOnDataSchema,
  avatarRenderTryOnResultSchema,
  bodyMeasureResultSchema,
  garmentGenerate3dDataSchema,
  garmentGenerate3dResultSchema,
} from '../contracts';

describe('garmentGenerate3dDataSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.3 example', () => {
    const result = garmentGenerate3dDataSchema.parse({
      garmentId: 'gar_1',
      processedImageKey: 'users/usr_1/garments/gar_1/processed.png',
      measurements: { lengthCm: 74.0, widthCm: 54.5 },
    });
    expect(result.garmentId).toBe('gar_1');
  });
});

describe('garmentGenerate3dResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.3 example', () => {
    const result = garmentGenerate3dResultSchema.parse({
      meshKey: 'users/usr_1/garments/gar_1/model.glb',
      textureKey: 'users/usr_1/garments/gar_1/texture.jpg',
      thumbnailKey: 'users/usr_1/garments/gar_1/model-thumb.webp',
      polyCount: 12000,
      fileSizeBytes: 1848000,
    });
    expect(result.polyCount).toBe(12000);
  });
});

describe('bodyMeasureResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.4 example', () => {
    const result = bodyMeasureResultSchema.parse({
      measurements: {
        heightCm: 175.5,
        chestCm: 96.2,
        waistCm: 82.1,
        hipsCm: 98.0,
        shoulderWidthCm: 45.3,
        armLengthCm: 62.0,
        inseamCm: 79.5,
        neckCircCm: 38.0,
      },
      confidence: 0.83,
      bodyType: 'MESOMORPH',
      photosDeleted: true,
    });
    expect(result.bodyType).toBe('MESOMORPH');
  });

  it('accepts a null bodyType', () => {
    const result = bodyMeasureResultSchema.parse({
      measurements: {
        heightCm: 175.5,
        chestCm: 96.2,
        waistCm: 82.1,
        hipsCm: 98.0,
        shoulderWidthCm: 45.3,
        armLengthCm: 62.0,
        inseamCm: 79.5,
        neckCircCm: 38.0,
      },
      confidence: 0.83,
      bodyType: null,
      photosDeleted: true,
    });
    expect(result.bodyType).toBeNull();
  });
});

describe('avatarGenerateResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.5 example', () => {
    const result = avatarGenerateResultSchema.parse({
      meshKey: 'users/usr_1/avatar/avt_1/model.glb',
      thumbnailKey: 'users/usr_1/avatar/avt_1/thumb.webp',
      polyCount: 15000,
      fileSizeBytes: 2400000,
      photosDeleted: true,
    });
    expect(result.fileSizeBytes).toBe(2400000);
  });
});

describe('avatarRenderTryOnDataSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.6 example', () => {
    const result = avatarRenderTryOnDataSchema.parse({
      avatarId: 'avt_1',
      avatarMeshKey: 'users/usr_1/avatar/avt_1/model.glb',
      outfitId: 'outfit_1',
      items: [
        {
          outfitItemId: 'outfit_item_1',
          garmentId: 'gar_1',
          catalogItemId: null,
          category: 'TOP',
          processedImageKey: 'users/usr_1/garments/gar_1/processed.png',
          meshKey: 'users/usr_1/garments/gar_1/model.glb',
          textureKey: 'users/usr_1/garments/gar_1/texture.jpg',
        },
      ],
      options: { output: 'BOTH', pose: 'FRONT_STANDING' },
    });
    expect(result.items).toHaveLength(1);
  });

  it('rejects an outfit snapshot with no items', () => {
    expect(() =>
      avatarRenderTryOnDataSchema.parse({
        avatarId: 'avt_1',
        avatarMeshKey: 'users/usr_1/avatar/avt_1/model.glb',
        outfitId: 'outfit_1',
        items: [],
        options: { output: 'BOTH', pose: 'FRONT_STANDING' },
      }),
    ).toThrow();
  });
});

describe('avatarRenderTryOnResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.6 example', () => {
    const result = avatarRenderTryOnResultSchema.parse({
      avatarId: 'avt_1',
      outfitId: 'outfit_1',
      previewKey: 'users/usr_1/outfits/outfit_1/try-on/job_1/preview.webp',
      sceneKey: 'users/usr_1/outfits/outfit_1/try-on/job_1/scene.glb',
      thumbnailKey: 'users/usr_1/outfits/outfit_1/try-on/job_1/thumb.webp',
      modelVersion: 'vto-0.1.0',
      fileSizeBytes: 3200000,
      durationMs: 24000,
    });
    expect(result.previewKey).toContain('/try-on/');
  });
});
