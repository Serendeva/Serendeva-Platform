import { ApiClientError } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CatalogDetailView } from '../catalog-detail';
import { fakeGarment, fakeQuery } from './fixtures';
import type { QueryResultLike } from '@/lib/view-state';

type Row = [string, QueryResultLike<GarmentResponse>, string[], string[]];

const loaded = { status: 'success', fetchStatus: 'idle' } as const;
const failed = { status: 'error', fetchStatus: 'idle' } as const;

describe('CatalogDetailView', () => {
  it.each<Row>([
    ['loading', fakeQuery({}), ['aria-busy="true"'], []],
    [
      'not found',
      fakeQuery({ ...failed, error: new ApiClientError('GARMENT_NOT_FOUND', 'x', 404) }),
      ['We can&#x27;t find this piece', '<h1'],
      ['GARMENT_NOT_FOUND'],
    ],
    ['offline', fakeQuery({ fetchStatus: 'paused' }), ['You&#x27;re offline.', 'Try again'], []],
    [
      'unreachable',
      fakeQuery({ ...failed, error: new TypeError('Failed to fetch') }),
      ['We can&#x27;t reach Séréndeva right now.'],
      [],
    ],
    [
      'ready with photo',
      fakeQuery({
        ...loaded,
        data: fakeGarment({ processedImageUrl: 'https://cdn.example/a.png' }),
      }),
      ['>Linen shirt</h1>', 'Ready', 'Casual', 'alt="Linen shirt"'],
      ['READY'],
    ],
    [
      'ready without name or photo',
      fakeQuery({ ...loaded, data: fakeGarment({ name: null }) }),
      ['Untitled garment'],
      ['<img'],
    ],
    [
      'stale',
      fakeQuery({ ...loaded, fetchStatus: 'paused', data: fakeGarment() }),
      ['Linen shirt', 'Updating when you&#x27;re back online.'],
      ['role="alert"'],
    ],
  ])('%s', (_state, query, present, absent) => {
    const html = renderToStaticMarkup(<CatalogDetailView query={query} online />);

    for (const text of present) expect(html).toContain(text);
    for (const text of absent) expect(html).not.toContain(text);
  });
});
