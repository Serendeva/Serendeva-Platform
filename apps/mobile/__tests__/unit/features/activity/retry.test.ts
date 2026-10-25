import type { JobResponse } from '@serendeva/types';
import {
  RETRY_WINDOW_MS,
  destinationFor,
  retryFor,
} from '../../../../src/features/activity/utils/retry';

const NOW = Date.parse('2026-10-25T12:00:00.000Z');
const HOUR = 60 * 60_000;
const at = (msAgo: number): string => new Date(NOW - msAgo).toISOString();

let counter = 0;
const job = (overrides: Partial<JobResponse> = {}): JobResponse => ({
  id: `job_${(counter += 1)}`,
  type: 'garment:process',
  status: 'FAILED',
  progress: 0,
  entityId: 'ent_1',
  entityType: null,
  result: null,
  error: { code: 'WORKER_FAILED', message: 'x' },
  queuedAt: at(2 * HOUR),
  startedAt: null,
  completedAt: at(2 * HOUR - 30_000),
  ...overrides,
});
const MAIN_TRY_ON = {
  name: 'Main',
  params: { screen: 'TryOn', params: { outfitId: 'ent_1' } },
} as const;
const retry = (failed: JobResponse, ...others: JobResponse[]) =>
  retryFor(failed, [failed, ...others], NOW);

describe('where a row leads', () => {
  it.each([
    [
      'garment:process',
      { name: 'GarmentDetail', params: { garmentId: 'ent_1' } },
    ],
    ['avatar:generate', { name: 'BodyScanResult', params: undefined }],
    ['avatar:render-try-on', MAIN_TRY_ON],
    ['outfit:recommend', { name: 'Main', params: { screen: 'Outfits' } }],
  ] as const)('%s', (type, destination) => {
    expect(destinationFor(job({ type }))).toEqual(destination);
  });

  it('leads nowhere for a job with nothing to open, and opens the Avatar tab bare when the outfit is unknown', () => {
    expect(destinationFor(job({ entityId: null }))).toBeNull();
    expect(destinationFor(job({ type: 'body:measure' }))).toBeNull();
    expect(
      destinationFor(job({ type: 'something:new' as JobResponse['type'] })),
    ).toBeNull();
    expect(
      destinationFor(job({ type: 'avatar:render-try-on', entityId: null })),
    ).toEqual({
      name: 'Main',
      params: { screen: 'TryOn', params: undefined },
    });
  });
});

describe('trying again re-enters the flow the job came from', () => {
  it.each([
    ['garment:process', { name: 'AddClothing', params: undefined }, false],
    ['avatar:generate', { name: 'BodyScanIntro', params: undefined }, false],
    ['avatar:render-try-on', MAIN_TRY_ON, false],
    ['outfit:recommend', { name: 'Main', params: { screen: 'Outfits' } }, true],
  ] as const)('%s', (type, destination, refreshesSuggestions) => {
    expect(retry(job({ type }))).toEqual({ destination, refreshesSuggestions });
  });

  it('offers nothing for a measurement or unknown type, or for a job that did not fail', () => {
    expect(retry(job({ type: 'body:measure' }))).toBeNull();
    expect(
      retry(job({ type: 'something:new' as JobResponse['type'] })),
    ).toBeNull();
    for (const status of ['QUEUED', 'PROCESSING', 'COMPLETED'] as const) {
      expect(retry(job({ status, error: null }))).toBeNull();
    }
  });
});

describe('when trying again is no longer offered', () => {
  it('stops after a day, counted from when it finished, or from when it was queued if it never did', () => {
    expect(retry(job({ completedAt: at(RETRY_WINDOW_MS) }))).not.toBeNull();
    expect(retry(job({ completedAt: at(RETRY_WINDOW_MS + 1) }))).toBeNull();
    expect(
      retry(job({ completedAt: null, queuedAt: at(HOUR) })),
    ).not.toBeNull();
    expect(
      retry(job({ completedAt: null, queuedAt: at(RETRY_WINDOW_MS + HOUR) })),
    ).toBeNull();
  });

  it('stops once a newer job of the same kind has not failed', () => {
    const failed = job({ queuedAt: at(3 * HOUR) });
    for (const status of ['QUEUED', 'PROCESSING', 'COMPLETED'] as const) {
      expect(
        retry(failed, job({ status, error: null, queuedAt: at(HOUR) })),
      ).toBeNull();
    }
  });

  it('keeps offering it when the newer job also failed, is older, or is another kind', () => {
    const failed = job({ queuedAt: at(3 * HOUR) });
    const others = [
      job({ queuedAt: at(HOUR) }),
      job({ status: 'COMPLETED', error: null, queuedAt: at(5 * HOUR) }),
      job({ type: 'avatar:generate', status: 'COMPLETED', queuedAt: at(HOUR) }),
    ];
    expect(retry(failed, ...others)).not.toBeNull();
  });
});
