import { describe, expect, it } from 'vitest';
import {
  avatarGenerateResultSchema,
  avatarRenderTryOnDataSchema,
  avatarRenderTryOnResultSchema,
  bodyMeasureResultSchema,
  catalogProcessDataSchema,
  catalogProcessResultSchema,
  CONTRACT_VERSION,
  garmentGenerate3dDataSchema,
  garmentGenerate3dResultSchema,
  jobEnvelopeSchema,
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

describe('CONTRACT_VERSION', () => {
  it('is 2.0.0 after tightening the required job envelope traceId', () => {
    expect(CONTRACT_VERSION).toBe('2.0.0');
  });
});

describe('jobEnvelopeSchema traceId', () => {
  const envelope = {
    contractVersion: CONTRACT_VERSION,
    jobId: 'job_1',
    traceId: 'trace_1',
    userId: null,
    enqueuedAt: '2026-12-31T12:00:00.000Z',
    data: {},
  };

  it('accepts and preserves a nonblank traceId', () => {
    const traceId = '  trace_1  ';
    expect(jobEnvelopeSchema.parse({ ...envelope, traceId }).traceId).toBe(traceId);
  });

  it.each(['', ' \t\n '])('rejects a blank traceId (%j)', (traceId) => {
    expect(() => jobEnvelopeSchema.parse({ ...envelope, traceId })).toThrow();
  });
});

const catalogData = {
  catalogItemId: 'cat_1',
  vendorId: 'ven_1',
  originalImageKey: 'vendors/ven_1/catalog/cat_1/original.jpg',
  options: { generate3d: false },
  vendorHints: {
    category: 'TOP',
    style: 'SMART_CASUAL',
    primaryColor: '#4A90D9',
    tags: ['oxford'],
  },
};

describe('catalogProcessDataSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.8 example', () => {
    const result = catalogProcessDataSchema.parse(catalogData);
    expect(result.vendorHints.category).toBe('TOP');
    expect(result.options.generate3d).toBe(false);
  });

  it('defaults options and vendorHints so a minimal payload is valid', () => {
    const { options: _o, vendorHints: _v, ...minimal } = catalogData;
    const result = catalogProcessDataSchema.parse(minimal);
    expect(result.options).toEqual({ generate3d: false });
    expect(result.vendorHints).toEqual({});
  });

  it('ignores fields a later minor version adds (additive evolution)', () => {
    const result = catalogProcessDataSchema.parse({
      ...catalogData,
      options: { generate3d: true, futureFlag: 1 },
      vendorHints: { brand: 'Acme' },
      somethingNew: true,
    });
    expect(result.options.generate3d).toBe(true);
  });

  it('rejects a payload with no original image key', () => {
    const { originalImageKey: _k, ...rest } = catalogData;
    expect(() => catalogProcessDataSchema.parse(rest)).toThrow();
  });

  it('rejects a vendor hint category outside the GarmentCategory enum', () => {
    expect(() =>
      catalogProcessDataSchema.parse({ ...catalogData, vendorHints: { category: 'HAT_STAND' } }),
    ).toThrow();
  });
});

const catalogResult = {
  processedImageKey: 'vendors/ven_1/catalog/cat_1/processed.png',
  thumbnailKey: 'vendors/ven_1/catalog/cat_1/thumb.webp',
  classification: {
    category: 'TOP',
    style: 'SMART_CASUAL',
    primaryColor: '#4A90D9',
    secondaryColor: null,
    colorPalette: ['#4A90D9'],
    fabric: 'cotton',
    tags: ['oxford'],
    confidence: 0.91,
  },
  detectedMeasurements: null,
  asset3d: {
    meshKey: 'vendors/ven_1/catalog/cat_1/model.glb',
    textureKey: 'vendors/ven_1/catalog/cat_1/texture.jpg',
    thumbnailKey: 'vendors/ven_1/catalog/cat_1/model-thumb.webp',
    polyCount: 12000,
    fileSizeBytes: 1848000,
  },
  extra: { brandColorName: 'Oxford Blue' },
};

describe('catalogProcessResultSchema', () => {
  it('parses the CONTRACTS_AND_EVENTS.md §3.8 example', () => {
    const result = catalogProcessResultSchema.parse(catalogResult);
    expect(result.asset3d?.polyCount).toBe(12000);
    expect(result.extra).toEqual({ brandColorName: 'Oxford Blue' });
  });

  it('accepts a 2D-only result (no 3D asset, no extra)', () => {
    const { asset3d: _a, extra: _e, ...twoD } = catalogResult;
    const result = catalogProcessResultSchema.parse(twoD);
    expect(result.asset3d).toBeNull();
    expect(result.extra).toEqual({});
  });

  it('allows a 3D asset without texture or thumbnail (matches Catalog3DAsset)', () => {
    const result = catalogProcessResultSchema.parse({
      ...catalogResult,
      asset3d: { ...catalogResult.asset3d, textureKey: null, thumbnailKey: null },
    });
    expect(result.asset3d?.textureKey).toBeNull();
  });

  it('rejects a classification confidence above 1', () => {
    expect(() =>
      catalogProcessResultSchema.parse({
        ...catalogResult,
        classification: { ...catalogResult.classification, confidence: 1.5 },
      }),
    ).toThrow();
  });
});
