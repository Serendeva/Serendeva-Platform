import { isEventPayload } from '../../../../src/core/infrastructure/realtime/events';

describe('job events', () => {
  const failed = {
    jobId: 'job_1',
    type: 'avatar:generate',
    entityId: 'av_1',
    error: { code: 'WORKER_FAILED', message: 'worker error' },
  };
  const completed = {
    jobId: 'job_2',
    type: 'outfit:recommend',
    entityId: 'ent_1',
    result: { outfitIds: [] },
  };

  it('accepts a finished job that belongs to a thing, or to no thing (a null entityId)', () => {
    expect(isEventPayload('job:completed', completed)).toBe(true);
    expect(isEventPayload('job:failed', failed)).toBe(true);
    expect(
      isEventPayload('job:completed', { ...completed, entityId: null }),
    ).toBe(true);
    expect(isEventPayload('job:failed', { ...failed, entityId: null })).toBe(
      true,
    );
  });

  it('still drops an entityId that is neither text nor null, or missing', () => {
    expect(isEventPayload('job:failed', { ...failed, entityId: 7 })).toBe(
      false,
    );
    expect(
      isEventPayload('job:completed', {
        jobId: 'job_3',
        type: 'garment:process',
      }),
    ).toBe(false);
  });
});
