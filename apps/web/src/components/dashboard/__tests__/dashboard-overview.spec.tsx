import { ApiClientError } from '@serendeva/api-client';
import type { AvatarResponse, GarmentResponse, WardrobeStatsResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardOverviewView } from '../dashboard-overview';
import { fakeGarment, fakeQuery } from './fixtures';

type Q<T> = ReturnType<typeof fakeQuery<T>>;

const loaded = { status: 'success', fetchStatus: 'idle' } as const;
const failed = { status: 'error', fetchStatus: 'idle' } as const;
const stats: WardrobeStatsResponse = { totalCount: 0, byCategory: {}, mostWorn: [] };

interface Props {
  readonly stats?: Q<WardrobeStatsResponse>;
  readonly garments?: Q<readonly GarmentResponse[]>;
  readonly avatar?: Q<AvatarResponse>;
}

function render({ stats: s, garments, avatar }: Props): string {
  return renderToStaticMarkup(
    <DashboardOverviewView
      stats={s ?? fakeQuery({})}
      garments={garments ?? fakeQuery({})}
      avatar={avatar ?? fakeQuery({})}
      online
    />,
  );
}

describe('DashboardOverviewView', () => {
  it('shows skeletons, not placeholders, while everything loads', () => {
    const html = render({});

    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('...');
  });

  it('shows a real zero and an empty wardrobe once loaded', () => {
    const html = render({
      stats: fakeQuery({ ...loaded, data: stats }),
      garments: fakeQuery({ ...loaded, data: [] }),
    });

    expect(html).toMatch(/Garments<\/dt><dd[^>]*><span[^>]*>0</);
    expect(html).toContain('Your wardrobe is empty');
    expect(html).toContain('No categories yet');
  });

  it('counts ready pieces among the latest and labels the caption honestly', () => {
    const html = render({
      stats: fakeQuery({ ...loaded, data: { ...stats, totalCount: 9, byCategory: { TOP: 4 } } }),
      garments: fakeQuery({
        ...loaded,
        data: [fakeGarment(), fakeGarment({ id: 'g2', status: 'PROCESSING' })],
      }),
    });

    expect(html).toContain('Among your 5 latest');
    expect(html).toMatch(/Ready items<\/dt><dd[^>]*><span[^>]*>1</);
    expect(html).toContain('Processing');
    expect(html).toContain('Top');
  });

  it('shows "Not created" only for AVATAR_NOT_FOUND', () => {
    const html = render({
      avatar: fakeQuery({
        ...failed,
        error: new ApiClientError('AVATAR_NOT_FOUND', 'x', 404),
      }),
    });

    expect(html).toContain('Not created');
  });

  it('shows an in-card error for any other avatar failure', () => {
    const html = render({
      avatar: fakeQuery({ ...failed, error: new ApiClientError('INTERNAL_ERROR', 'x', 500) }),
    });

    expect(html).not.toContain('Not created');
    expect(html).toContain('Something went wrong on our side.');
    expect(html).toContain('Try again');
  });

  it('shows offline errors with retry where data is missing', () => {
    const html = render({
      stats: fakeQuery({ fetchStatus: 'paused' }),
      garments: fakeQuery({ fetchStatus: 'paused' }),
    });

    expect(html).toContain('You&#x27;re offline.');
    expect(html).toContain('Not available right now');
  });

  it('keeps cached data and notes the paused refresh', () => {
    const html = render({
      stats: fakeQuery({
        status: 'success',
        fetchStatus: 'paused',
        data: { ...stats, totalCount: 4 },
      }),
      garments: fakeQuery({ ...loaded, data: [fakeGarment()] }),
    });

    expect(html).toContain('Updating when you&#x27;re back online.');
    expect(html).toMatch(/Garments<\/dt><dd[^>]*><span[^>]*>4</);
  });
});
