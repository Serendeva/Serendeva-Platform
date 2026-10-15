import { ApiClientError } from '@serendeva/api-client';
import type { AvatarResponse, GarmentResponse, WardrobeStatsResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardOverviewView } from '../dashboard-overview';
import { fakeGarment, fakeQuery } from './fixtures';
import type { QueryResultLike } from '@/lib/view-state';

type Row = [
  string,
  QueryResultLike<WardrobeStatsResponse>,
  QueryResultLike<readonly GarmentResponse[]>,
  QueryResultLike<AvatarResponse>,
  (string | RegExp)[],
  string[],
];

const loaded = { status: 'success', fetchStatus: 'idle' } as const;
const failed = { status: 'error', fetchStatus: 'idle' } as const;
const stats: WardrobeStatsResponse = { totalCount: 0, byCategory: {}, mostWorn: [] };
const stat = (label: string, value: string): RegExp =>
  new RegExp(`${label}</dt><dd[^>]*><span[^>]*>${value}<`);

const pending = fakeQuery<never>({});
const readyGarments = fakeQuery({
  ...loaded,
  data: [fakeGarment(), fakeGarment({ id: 'g2', status: 'PROCESSING' })],
});

describe('DashboardOverviewView', () => {
  it.each<Row>([
    [
      'loading shows skeletons, not placeholders',
      pending,
      pending,
      pending,
      ['aria-busy="true"'],
      ['...'],
    ],
    [
      'zero and empty are real values',
      fakeQuery({ ...loaded, data: stats }),
      fakeQuery({ ...loaded, data: [] }),
      pending,
      [stat('Garments', '0'), 'Your wardrobe is empty', 'No categories yet'],
      [],
    ],
    [
      'ready counts, readable labels, honest caption',
      fakeQuery({ ...loaded, data: { ...stats, totalCount: 9, byCategory: { TOP: 4 } } }),
      readyGarments,
      pending,
      [stat('Ready items', '1'), 'Among your 5 latest', 'Processing', 'Top'],
      ['TOP'],
    ],
    [
      'avatar AVATAR_NOT_FOUND is "Not created"',
      pending,
      pending,
      fakeQuery({ ...failed, error: new ApiClientError('AVATAR_NOT_FOUND', 'x', 404) }),
      ['Not created'],
      [],
    ],
    [
      'any other avatar failure is an in-card error',
      pending,
      pending,
      fakeQuery({ ...failed, error: new ApiClientError('INTERNAL_ERROR', 'x', 500) }),
      ['Something went wrong on our side.', 'Try again'],
      ['Not created'],
    ],
    [
      'offline without data',
      fakeQuery({ fetchStatus: 'paused' }),
      fakeQuery({ fetchStatus: 'paused' }),
      pending,
      ['You&#x27;re offline.', 'Not available right now'],
      [],
    ],
    [
      'stale keeps cached data',
      fakeQuery({ ...loaded, fetchStatus: 'paused', data: { ...stats, totalCount: 4 } }),
      readyGarments,
      pending,
      ['Updating when you&#x27;re back online.', stat('Garments', '4')],
      [],
    ],
  ])('%s', (_state, statsQuery, garments, avatar, present, absent) => {
    const html = renderToStaticMarkup(
      <DashboardOverviewView stats={statsQuery} garments={garments} avatar={avatar} online />,
    );

    for (const text of present) {
      if (typeof text === 'string') expect(html).toContain(text);
      else expect(html).toMatch(text);
    }
    for (const text of absent) expect(html).not.toContain(text);
  });
});
