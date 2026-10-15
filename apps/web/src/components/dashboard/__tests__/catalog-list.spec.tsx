import { ApiClientError } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CatalogListView } from '../catalog-list';
import { fakeGarment, fakeQuery } from './fixtures';
import type { QueryResultLike } from '@/lib/view-state';

type Row = [string, QueryResultLike<readonly GarmentResponse[]>, string[], string[]];

const loaded = { status: 'success', fetchStatus: 'idle' } as const;
const failed = { status: 'error', fetchStatus: 'idle' } as const;

describe('CatalogListView', () => {
  it.each<Row>([
    ['loading', fakeQuery({}), ['aria-busy="true"', 'Your 20 most recent pieces'], []],
    ['offline', fakeQuery({ fetchStatus: 'paused' }), ['You&#x27;re offline.', 'Try again'], []],
    [
      'error (mapped, no code or raw message)',
      fakeQuery({ ...failed, error: new ApiClientError('INTERNAL_ERROR', 'Prisma P2002', 500) }),
      ['role="alert"', 'Something went wrong on our side.'],
      ['INTERNAL_ERROR', 'Prisma'],
    ],
    ['empty', fakeQuery({ ...loaded, data: [] }), ['Your catalog is empty'], ['<table']],
    [
      'ready (links, readable labels)',
      fakeQuery({ ...loaded, data: [fakeGarment()] }),
      ['href="/catalog/g1"', 'Linen shirt', 'Casual', 'Ready'],
      ['READY', 'role="status"'],
    ],
    [
      'stale (data kept, refresh paused)',
      fakeQuery({ ...loaded, fetchStatus: 'paused', data: [fakeGarment()] }),
      ['Linen shirt', 'Updating when you&#x27;re back online.'],
      ['role="alert"'],
    ],
  ])('%s', (_state, query, present, absent) => {
    const html = renderToStaticMarkup(<CatalogListView query={query} online />);

    for (const text of present) expect(html).toContain(text);
    for (const text of absent) expect(html).not.toContain(text);
  });
});
