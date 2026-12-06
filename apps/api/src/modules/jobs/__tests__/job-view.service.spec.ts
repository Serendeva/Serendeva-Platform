import { describe, expect, it, vi } from 'vitest';
import type { StorageService } from '../../../infrastructure/storage/storage.service';
import { JobViewService, type JobRow } from '../job-view.service';

const QUEUED_AT = new Date('2026-10-18T08:00:00.000Z');
const STARTED_AT = new Date('2026-10-18T08:00:05.000Z');
const DONE_AT = new Date('2026-10-18T08:00:20.000Z');

function row(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: 'job_1',
    type: 'garment:process',
    status: 'COMPLETED',
    entityId: 'gar_1',
    entityType: 'garment',
    userId: 'u_1',
    result: null,
    errorCode: null,
    errorMessage: null,
    queuedAt: QUEUED_AT,
    startedAt: STARTED_AT,
    completedAt: DONE_AT,
    ...overrides,
  };
}

const garmentResult = {
  processedImageKey: 'users/u_1/garments/gar_1/processed.webp',
  thumbnailKey: 'users/u_1/garments/gar_1/thumb.webp',
  classification: {
    category: 'TOP',
    style: 'CASUAL',
    primaryColor: '#4A90D9',
    secondaryColor: null,
    colorPalette: ['#4A90D9'],
    fabric: 'cotton',
    tags: ['tee'],
    confidence: 0.93,
  },
  detectedMeasurements: { lengthCm: 70, widthCm: 50, sleeveLenCm: null, sizeLabel: 'M' },
};

const FOLDER = 'users/u_1/outfits/o_1/try-on/job_1/';
const tryOnResult = (overrides: Record<string, unknown> = {}) => ({
  avatarId: 'a_1',
  outfitId: 'o_1',
  previewKey: `${FOLDER}preview.webp`,
  sceneKey: `${FOLDER}scene.glb`,
  thumbnailKey: null,
  modelVersion: 'v1',
  fileSizeBytes: 10,
  durationMs: 5,
  ...overrides,
});

function makeService() {
  const storage = { getSignedUrl: vi.fn(async (key: string) => `https://signed.test/${key}`) };
  return { storage, service: new JobViewService(storage as unknown as StorageService) };
}

const FORBIDDEN_KEYS = [
  'payload',
  'inputHash',
  'traceId',
  'contractVersion',
  'attempts',
  'errorMessage',
  'userId',
];

describe('JobViewService - envelope', () => {
  it('maps the row to the public shape with ISO dates', async () => {
    const { service } = makeService();
    const view = await service.toResponse(row({ result: garmentResult }));
    expect(view).toMatchObject({
      id: 'job_1',
      type: 'garment:process',
      status: 'COMPLETED',
      entityId: 'gar_1',
      entityType: 'garment',
      queuedAt: '2026-10-18T08:00:00.000Z',
      startedAt: '2026-10-18T08:00:05.000Z',
      completedAt: '2026-10-18T08:00:20.000Z',
    });
  });

  it('keeps null timestamps null', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({ status: 'QUEUED', startedAt: null, completedAt: null }),
    );
    expect(view.startedAt).toBeNull();
    expect(view.completedAt).toBeNull();
  });

  it.each([
    ['QUEUED', 0],
    ['PROCESSING', 0],
    ['COMPLETED', 100],
    ['FAILED', 100],
  ] as const)('reports coarse progress for %s', async (status, progress) => {
    const { service } = makeService();
    expect((await service.toResponse(row({ status }))).progress).toBe(progress);
  });

  it('never exposes internal columns', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({ result: garmentResult, errorCode: 'X', errorMessage: 'secret stack' }),
    );
    for (const key of FORBIDDEN_KEYS) expect(Object.keys(view)).not.toContain(key);
  });
});

describe('JobViewService - result projection', () => {
  it('projects a garment result to ids and labels only (no keys)', async () => {
    const { service } = makeService();
    const view = await service.toResponse(row({ result: garmentResult }));
    expect(view.result).toEqual({ garmentId: 'gar_1', category: 'TOP', primaryColor: '#4A90D9' });
    expect(JSON.stringify(view)).not.toContain('users/u_1');
  });

  it('projects an outfit recommendation to the ids of the stored outfits only', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({
        type: 'outfit:recommend',
        entityType: 'suggestions',
        entityId: 'DAILY',
        result: { outfitIds: ['o_1', 'o_2'], modelVersion: 'fim-1' },
      }),
    );
    expect(view.result).toEqual({ outfitIds: ['o_1', 'o_2'] });
  });

  it('never projects a raw worker recommendation result (reasoning, garment ids)', async () => {
    const { service } = makeService();
    const raw = {
      modelVersion: 'fim-1',
      outfits: [{ matchScore: 90, reasoning: 'private detail', items: [{ garmentId: 'g_1' }] }],
    };
    const view = await service.toResponse(
      row({ type: 'outfit:recommend', entityType: 'suggestions', entityId: 'DAILY', result: raw }),
    );
    expect(view.result).toBeNull();
  });

  it('projects an empty recommendation as an empty id list, not as missing', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({
        type: 'outfit:recommend',
        entityType: 'suggestions',
        entityId: 'DAILY',
        result: { outfitIds: [], modelVersion: 'fim-1' },
      }),
    );
    expect(view.result).toEqual({ outfitIds: [] });
  });

  it('projects an avatar result to the avatar id only', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({
        type: 'avatar:generate',
        entityId: 'avt_1',
        entityType: 'avatar',
        result: {
          meshKey: 'users/u_1/avatar/avt_1/model.glb',
          thumbnailKey: 't',
          polyCount: 1,
          fileSizeBytes: 1,
          photosDeleted: true,
        },
      }),
    );
    expect(view.result).toEqual({ avatarId: 'avt_1' });
  });

  it('signs try-on URLs for keys inside the job folder (null stays null)', async () => {
    const { service, storage } = makeService();
    const view = await service.toResponse(
      row({
        type: 'avatar:render-try-on',
        entityId: 'o_1',
        entityType: 'outfit',
        result: tryOnResult(),
      }),
    );
    expect(view.result).toEqual({
      avatarId: 'a_1',
      outfitId: 'o_1',
      previewUrl: `https://signed.test/${FOLDER}preview.webp`,
      sceneUrl: `https://signed.test/${FOLDER}scene.glb`,
      thumbnailUrl: null,
    });
    expect(storage.getSignedUrl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['another user', { previewKey: 'users/u_2/outfits/o_1/try-on/job_1/preview.webp' }],
    ['another job', { sceneKey: 'users/u_1/outfits/o_1/try-on/job_9/scene.glb' }],
    ['a traversal', { previewKey: `${FOLDER}../job_2/preview.webp` }],
  ])('returns no result and signs nothing when a try-on key points at %s', async (_label, bad) => {
    const { service, storage } = makeService();
    const view = await service.toResponse(
      row({ type: 'avatar:render-try-on', entityId: 'o_1', result: tryOnResult(bad) }),
    );
    expect(view.result).toBeNull();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it('returns no result when the stored try-on result is for a different outfit than the job', async () => {
    const { service, storage } = makeService();
    const view = await service.toResponse(
      row({
        type: 'avatar:render-try-on',
        entityId: 'o_other',
        result: tryOnResult(),
      }),
    );
    expect(view.result).toBeNull();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it('returns no result for a try-on job without an owner (cannot prove the folder)', async () => {
    const { service, storage } = makeService();
    const view = await service.toResponse(
      row({ type: 'avatar:render-try-on', userId: null, result: tryOnResult() }),
    );
    expect(view.result).toBeNull();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
  });

  it.each([
    ['garment:process', { nonsense: true }],
    ['avatar:render-try-on', { previewKey: 42 }],
  ] as const)(
    'returns no result when a stored %s result fails its schema',
    async (type, stored) => {
      const { service } = makeService();
      expect((await service.toResponse(row({ type, result: stored }))).result).toBeNull();
    },
  );

  it.each(['garment:generate-3d', 'outfit:recommend', 'catalog:process'] as const)(
    'never leaks the raw result of the not-yet-projected type %s',
    async (type) => {
      const { service } = makeService();
      const view = await service.toResponse(
        row({ type, result: { secretKey: 'users/u_1/x', waist: 81 } }),
      );
      expect(view.result).toBeNull();
      expect(JSON.stringify(view)).not.toContain('secretKey');
    },
  );

  it('projects a body scan to the id of the stored metrics and the score, never the measurements', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      row({
        type: 'body:measure',
        entityType: 'user',
        entityId: 'u_1',
        result: { bodyMetricsId: 'bm_1', confidence: 0.83 },
      }),
    );
    expect(view.result).toEqual({ bodyMetricsId: 'bm_1', confidence: 0.83 });
  });

  it('never projects a raw worker body result (measurements, body type) that was not rewritten', async () => {
    const { service } = makeService();
    const raw = {
      measurements: { heightCm: 175 },
      confidence: 0.9,
      bodyType: 'X',
      photosDeleted: true,
    };
    const view = await service.toResponse(
      row({ type: 'body:measure', entityType: 'user', entityId: 'u_1', result: raw }),
    );
    expect(view.result).toBeNull();
    expect(JSON.stringify(view)).not.toContain('175');
  });

  it.each(['QUEUED', 'PROCESSING', 'FAILED'] as const)(
    'returns no result for a %s job even if one is stored',
    async (status) => {
      const { service } = makeService();
      expect((await service.toResponse(row({ status, result: garmentResult }))).result).toBeNull();
    },
  );
});

describe('JobViewService - errors', () => {
  const failed = (overrides: Partial<JobRow>) => row({ status: 'FAILED', ...overrides });

  it('is null for jobs that did not fail', async () => {
    const { service } = makeService();
    expect((await service.toResponse(row())).error).toBeNull();
  });

  it.each(['WORKER_FAILED', 'TIMED_OUT', 'ENQUEUE_FAILED', 'ATTEMPT_ABORTED'])(
    'replaces the stored text of platform error %s with a generic message',
    async (code) => {
      const { service } = makeService();
      const stack =
        'Error: ECONNREFUSED 10.0.0.5:5432\n    at Pool.connect (/srv/app/node_modules/pg/lib/pool.js:1:1)';
      const view = await service.toResponse(failed({ errorCode: code, errorMessage: stack }));
      expect(view.error?.code).toBe(code);
      expect(view.error?.message).not.toContain('ECONNREFUSED');
      expect(view.error?.message).not.toContain('node_modules');
      expect(view.error?.message.length).toBeGreaterThan(10);
    },
  );

  it.each([
    ['LOW_CONFIDENCE', 'Retake both photos'],
    ['INVALID_MEASUREMENTS', 'Retake both photos'],
    ['INVALID_RESULT', 'could not be used'],
    ['CONSENT_REVOKED', 'consent'],
  ])('shows the written text for the scan outcome %s, not the stored one', async (code, text) => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({ type: 'body:measure', errorCode: code, errorMessage: code }),
    );
    expect(view.error?.code).toBe(code);
    expect(view.error?.message).toContain(text);
    expect(view.error?.message).not.toBe(code);
  });

  it.each(['RESULT_KEYS_INVALID', 'RESULT_ASSET_MISSING'])(
    'shows a fixed message for %s and never the stored one',
    async (code) => {
      const { service } = makeService();
      const view = await service.toResponse(
        failed({ errorCode: code, errorMessage: 'users/usr_9/garments/gar_9/processed.png' }),
      );
      expect(view.error?.code).toBe(code);
      expect(view.error?.message).toBe('The result could not be used. Please try again.');
    },
  );

  it('passes a worker domain error message through, capped at 300 characters', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({
        errorCode: 'LANDMARKS_NOT_FOUND',
        errorMessage: 'We could not see your whole body. ' + 'x'.repeat(400),
      }),
    );
    expect(view.error?.code).toBe('LANDMARKS_NOT_FOUND');
    expect(view.error?.message.startsWith('We could not see your whole body.')).toBe(true);
    expect(view.error?.message.length).toBeLessThanOrEqual(300);
  });

  it.each([
    ['an unlisted worker code', 'MESH_EXPLODED'],
    ['the API-assigned UNKNOWN code', 'UNKNOWN'],
  ])('shows only the generic message for %s, whatever text is stored', async (_label, code) => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({ errorCode: code, errorMessage: 'FAILED result envelope is missing error details' }),
    );
    expect(view.error?.code).toBe(code);
    expect(view.error?.message).not.toContain('envelope');
  });

  it('withholds a listed worker message that mentions a storage path', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({
        errorCode: 'INPUT_ASSET_MISSING',
        errorMessage: 'asset users/u_1/tmp/body-photos/abc.jpg not found',
      }),
    );
    expect(view.error?.code).toBe('INPUT_ASSET_MISSING');
    expect(view.error?.message).not.toContain('users/');
    expect(view.error?.message).not.toContain('body-photos');
  });

  it.each([
    ['lowercase', 'boom_failed'],
    ['containing a path', 'users/u_1/x'],
    ['over 64 characters', 'A'.repeat(65)],
    ['empty', ''],
  ])('reports a malformed (%s) error code as UNKNOWN', async (_label, code) => {
    const { service } = makeService();
    const view = await service.toResponse(failed({ errorCode: code, errorMessage: 'detail' }));
    expect(view.error).toMatchObject({ code: 'UNKNOWN' });
    expect(view.error?.message).not.toContain('detail');
  });

  it('falls back to a generic UNKNOWN error when a failed job has no code', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({ errorCode: null, errorMessage: 'internal detail' }),
    );
    expect(view.error).toMatchObject({ code: 'UNKNOWN' });
    expect(view.error?.message).not.toContain('internal detail');
  });

  it('falls back to a generic message for a worker code with no message', async () => {
    const { service } = makeService();
    const view = await service.toResponse(
      failed({ errorCode: 'RENDER_FAILED', errorMessage: null }),
    );
    expect(view.error?.code).toBe('RENDER_FAILED');
    expect(view.error?.message.length).toBeGreaterThan(10);
  });
});
