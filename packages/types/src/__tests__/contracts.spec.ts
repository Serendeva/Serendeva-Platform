import { describe, expect, it } from 'vitest';
import {
  avatarGenerateResultSchema,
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
