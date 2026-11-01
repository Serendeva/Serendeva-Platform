import { Prisma } from '@serendeva/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BodyMeasureResultHandler } from '../body-detect/body-measure-result.handler';

type JobRow = { id: string; userId: string | null; entityId: string | null };
const JOB: JobRow = { id: 'job_1', userId: 'usr_1', entityId: 'usr_1' };

const MEASUREMENTS = {
  heightCm: 175.5,
  chestCm: 96.2,
  waistCm: 82.1,
  hipsCm: 98,
  shoulderWidthCm: 45.3,
  armLengthCm: 62,
  inseamCm: 79.5,
  neckCircCm: 38,
};

const result = (overrides: Record<string, unknown> = {}): unknown => ({
  measurements: MEASUREMENTS,
  confidence: 0.83,
  bodyType: 'MESOMORPH',
  photosDeleted: true,
  ...overrides,
});

function makeHandler() {
  const tx = {
    user: {
      findUnique: vi.fn(
        async (): Promise<{ isActive: boolean; bodyDataConsentAt: Date | null } | null> => ({
          isActive: true,
          bodyDataConsentAt: new Date(),
        }),
      ),
    },
    bodyMetrics: { upsert: vi.fn(async (_args: unknown) => ({ id: 'bm_1' })) },
    processingJob: { updateMany: vi.fn(async (_args: unknown) => ({ count: 1 })) },
  };
  const jobResults = { register: vi.fn() };
  const handler = new BodyMeasureResultHandler(jobResults as never);
  const run = (raw: unknown, job = JOB) => handler.onCompleted(tx as never, job, raw);
  return { tx, jobResults, handler, run };
}

/** The one write that turned the (already COMPLETED) job into a FAILED one, or undefined. */
function rejection(tx: ReturnType<typeof makeHandler>['tx']): { errorCode: string } | undefined {
  const calls = tx.processingJob.updateMany.mock.calls as unknown as [
    { data: { status?: string; errorCode: string } },
  ][];
  return calls.map(([arg]) => arg.data).find((data) => data.status === 'FAILED');
}

describe('BodyMeasureResultHandler', () => {
  let deps: ReturnType<typeof makeHandler>;
  beforeEach(() => {
    deps = makeHandler();
  });

  it('registers itself for body:measure at boot', () => {
    deps.handler.onModuleInit();
    expect(deps.jobResults.register).toHaveBeenCalledWith(deps.handler);
    expect(deps.handler.jobType).toBe('body:measure');
  });

  it('stores the eight measured columns as a photo scan, with the confidence', async () => {
    await expect(deps.run(result())).resolves.toEqual({ entityId: 'usr_1' });
    const arg = deps.tx.bodyMetrics.upsert.mock.calls[0]?.[0] as {
      where: unknown;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(arg.where).toEqual({ userId: 'usr_1' });
    const expected = {
      height: 175.5,
      chest: 96.2,
      waist: 82.1,
      hips: 98,
      shoulderWidth: 45.3,
      armLength: 62,
      inseam: 79.5,
      neckCirc: 38,
      source: 'photo',
      confidence: 0.83,
    };
    expect(arg.update).toEqual(expected);
    expect(arg.create).toEqual({ userId: 'usr_1', ...expected });
  });

  it('never touches weight or the foot measurements', async () => {
    await deps.run(result());
    const arg = deps.tx.bodyMetrics.upsert.mock.calls[0]?.[0] as { update: object };
    for (const column of ['weight', 'footLength', 'footWidth']) {
      expect(arg.update).not.toHaveProperty(column);
    }
  });

  it('replaces the stored result with ids and a score: the raw numbers do not stay on the job row', async () => {
    await deps.run(result());
    expect(deps.tx.processingJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job_1' },
      data: { result: { bodyMetricsId: 'bm_1', confidence: 0.83 } },
    });
    expect(rejection(deps.tx)).toBeUndefined();
  });

  it('still stores the measurements when the worker does not attest photosDeleted (the API deletes them itself)', async () => {
    await deps.run(result({ photosDeleted: false }));
    expect(deps.tx.bodyMetrics.upsert).toHaveBeenCalledTimes(1);
  });

  it('answers with the owner as the entity even if the job row lost its entityId', async () => {
    await expect(deps.run(result(), { ...JOB, entityId: null })).resolves.toEqual({
      entityId: 'usr_1',
    });
  });

  describe('refuses to store, and fails the job instead of throwing', () => {
    const expectRefused = async (code: string): Promise<void> => {
      expect(deps.tx.bodyMetrics.upsert).not.toHaveBeenCalled();
      expect(rejection(deps.tx)).toMatchObject({ errorCode: code });
      expect(deps.tx.processingJob.updateMany.mock.calls[0]?.[0]).toMatchObject({
        where: { id: 'job_1' },
        data: { result: Prisma.DbNull },
      });
    };

    it.each<[string, unknown]>([
      ['no result at all', null],
      ['a result of the wrong shape', { measurements: 'tall' }],
      ['a missing measurement', result({ measurements: { ...MEASUREMENTS, heightCm: undefined } })],
      [
        'a measurement that is not a number',
        result({ measurements: { ...MEASUREMENTS, heightCm: '175' } }),
      ],
    ])('on %s (INVALID_RESULT)', async (_label, raw) => {
      await expect(deps.run(raw)).resolves.toEqual({ entityId: 'usr_1' });
      await expectRefused('INVALID_RESULT');
    });

    it.each([
      ['a height of zero', { heightCm: 0 }],
      ['a negative waist', { waistCm: -80 }],
      ['a 40 m height', { heightCm: 4000 }],
      ['an absurd neck', { neckCircCm: 200 }],
    ])(
      'on %s (INVALID_MEASUREMENTS) - one bad value means none of them can be trusted',
      async (_label, bad) => {
        await deps.run(result({ measurements: { ...MEASUREMENTS, ...bad } }));
        await expectRefused('INVALID_MEASUREMENTS');
      },
    );

    it('accepts values exactly on the manual bounds', async () => {
      await deps.run(result({ measurements: { ...MEASUREMENTS, heightCm: 50, neckCircCm: 80 } }));
      expect(deps.tx.bodyMetrics.upsert).toHaveBeenCalledTimes(1);
    });

    it('on low confidence (LOW_CONFIDENCE) rather than overwrite good data with a guess', async () => {
      await deps.run(result({ confidence: 0.49 }));
      await expectRefused('LOW_CONFIDENCE');
    });

    it('stores a result exactly at the minimum confidence', async () => {
      await deps.run(result({ confidence: 0.5 }));
      expect(deps.tx.bodyMetrics.upsert).toHaveBeenCalledTimes(1);
    });

    it.each<[string, { isActive: boolean; bodyDataConsentAt: Date | null } | null]>([
      ['consent was withdrawn mid-scan', { isActive: true, bodyDataConsentAt: null }],
      ['the account is pending deletion', { isActive: false, bodyDataConsentAt: new Date() }],
      ['the account no longer exists', null],
    ])('when %s (CONSENT_REVOKED)', async (_label, user) => {
      deps.tx.user.findUnique.mockResolvedValueOnce(user);
      await deps.run(result());
      await expectRefused('CONSENT_REVOKED');
    });

    it('when the job has no owner (CONSENT_REVOKED)', async () => {
      await deps.run(result(), { ...JOB, userId: null });
      await expectRefused('CONSENT_REVOKED');
      expect(deps.tx.user.findUnique).not.toHaveBeenCalled();
    });
  });

  it('onFailed stores nothing and reports the owner as the entity', async () => {
    const out = await deps.handler.onFailed(deps.tx as never, JOB, {
      code: 'LANDMARKS_NOT_FOUND',
      message: 'no body found',
      retryable: false,
    });
    expect(out).toEqual({ entityId: 'usr_1' });
    expect(deps.tx.bodyMetrics.upsert).not.toHaveBeenCalled();
    expect(deps.tx.processingJob.updateMany).not.toHaveBeenCalled();
  });
});
