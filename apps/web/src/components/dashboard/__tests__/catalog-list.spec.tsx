import { ApiClientError } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CatalogListView } from '../catalog-list';
import { fakeGarment, fakeQuery } from './fixtures';

function render(
  query: ReturnType<typeof fakeQuery<readonly GarmentResponse[]>>,
  online = true,
): string {
  return renderToStaticMarkup(<CatalogListView query={query} online={online} />);
}

describe('CatalogListView', () => {
  it('shows a busy skeleton table while loading', () => {
    const html = render(fakeQuery({}));

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Your 20 most recent pieces');
  });

  it('shows the offline message with a retry when paused and nothing is cached', () => {
    const html = render(fakeQuery({ fetchStatus: 'paused' }));

    expect(html).toContain('You&#x27;re offline.');
    expect(html).toContain('Try again');
  });

  it('shows a mapped error, never the code or the raw message', () => {
    const html = render(
      fakeQuery({
        status: 'error',
        fetchStatus: 'idle',
        error: new ApiClientError('INTERNAL_ERROR', 'Prisma P2002', 500),
      }),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('Something went wrong on our side.');
    expect(html).not.toContain('INTERNAL_ERROR');
    expect(html).not.toContain('Prisma');
  });

  it('invites the user when the catalog is empty', () => {
    const html = render(fakeQuery({ status: 'success', fetchStatus: 'idle', data: [] }));

    expect(html).toContain('Your catalog is empty');
    expect(html).not.toContain('<table');
  });

  it('lists garments as links with readable labels', () => {
    const html = render(
      fakeQuery({ status: 'success', fetchStatus: 'idle', data: [fakeGarment()] }),
    );

    expect(html).toContain('href="/catalog/g1"');
    expect(html).toContain('Linen shirt');
    expect(html).toContain('Casual');
    expect(html).toContain('Ready');
    expect(html).not.toContain('READY');
    expect(html).not.toContain('role="status"');
  });

  it('keeps the data and says it is updating when a refresh is paused', () => {
    const html = render(
      fakeQuery({ status: 'success', fetchStatus: 'paused', data: [fakeGarment()] }),
    );

    expect(html).toContain('Linen shirt');
    expect(html).toContain('Updating when you&#x27;re back online.');
    expect(html).not.toContain('role="alert"');
  });
});
