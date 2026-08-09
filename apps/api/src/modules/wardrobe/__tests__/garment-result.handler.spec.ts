import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GarmentResultHandler } from '../garment-result.handler';

function makeResult(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    processedImageKey: 'users/usr_1/garments/gar_1/processed.png',
    thumbnailKey: 'users/usr_1/garments/gar_1/thumb.webp',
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
    ...overrides,
  };
}

function makeTx() {
  return {
    garment: {
      updateMany: vi.fn(
        async (_args: { where: { id: string }; data: Record<string, unknown> }) => ({
          count: 1,
        }),
      ),
    },
    garmentMetadata: {
      upsert: vi.fn(async (_args: { where: { garmentId: string } }) => ({})),
    },
  };
}

describe('GarmentResultHandler', () => {
  let jobResults: { register: ReturnType<typeof vi.fn> };
  let handler: GarmentResultHandler;

  beforeEach(() => {
    jobResults = { register: vi.fn() };
    handler = new GarmentResultHandler(jobResults as never);
  });

  it('should register itself with JobResultService on module init', () => {
    handler.onModuleInit();
    expect(jobResults.register).toHaveBeenCalledWith(handler);
  });

  it('should apply classification and mark the garment READY when confidence is high', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'gar_1' },
      makeResult(),
    );

    expect(entityId).toBe('gar_1');
    expect(tx.garment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'gar_1' },
        data: expect.objectContaining({ status: 'READY', category: 'TOP', style: 'SMART_CASUAL' }),
      }),
    );
  });

  it('should leave category and style null when confidence is below 0.6', async () => {
    const tx = makeTx();
    await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'gar_1' },
      makeResult({ classification: { ...makeResult().classification, confidence: 0.4 } }),
    );

    const call = tx.garment.updateMany.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data.category).toBeNull();
    expect(call.data.style).toBeNull();
    expect(call.data.status).toBe('READY');
  });

  it('should upsert GarmentMetadata when detectedMeasurements is present', async () => {
    const tx = makeTx();
    await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'gar_1' },
      makeResult({
        detectedMeasurements: { lengthCm: 74, widthCm: 54.5, sleeveLenCm: 63, sizeLabel: 'M' },
      }),
    );

    expect(tx.garmentMetadata.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { garmentId: 'gar_1' } }),
    );
  });

  it('does not throw and skips the metadata upsert when the garment row no longer exists (deleted mid-flight)', async () => {
    const tx = makeTx();
    tx.garment.updateMany.mockResolvedValueOnce({ count: 0 });

    const { entityId } = await handler.onCompleted(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'gar_1' },
      makeResult({
        detectedMeasurements: { lengthCm: 74, widthCm: 54.5, sleeveLenCm: 63, sizeLabel: 'M' },
      }),
    );

    expect(entityId).toBe('gar_1');
    expect(tx.garmentMetadata.upsert).not.toHaveBeenCalled();
  });

  it('should mark the garment FAILED with the error message on onFailed', async () => {
    const tx = makeTx();
    const { entityId } = await handler.onFailed(
      tx as never,
      { id: 'job_1', userId: 'usr_1', entityId: 'gar_1' },
      {
        code: 'BG_REMOVAL_FAILED',
        message: 'no garment detected',
        retryable: false,
      },
    );

    expect(entityId).toBe('gar_1');
    expect(tx.garment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'FAILED', errorMessage: 'no garment detected' } }),
    );
  });
});
