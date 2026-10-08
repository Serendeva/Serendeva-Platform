import { ApiClientError } from '@serendeva/api-client';
import type { GarmentResponse } from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CatalogDetailView } from '../catalog-detail';
import { fakeGarment, fakeQuery } from './fixtures';

function render(query: ReturnType<typeof fakeQuery<GarmentResponse>>): string {
  return renderToStaticMarkup(<CatalogDetailView query={query} online />);
}

const loaded = { status: 'success', fetchStatus: 'idle' } as const;

describe('CatalogDetailView', () => {
  it('shows a busy skeleton while loading', () => {
    expect(render(fakeQuery({}))).toContain('aria-busy="true"');
  });

  it('says so when the garment does not exist', () => {
    const html = render(
      fakeQuery({
        status: 'error',
        fetchStatus: 'idle',
        error: new ApiClientError('GARMENT_NOT_FOUND', 'x', 404),
      }),
    );

    expect(html).toContain('We can&#x27;t find this piece');
    expect(html).toContain('<h1');
    expect(html).not.toContain('GARMENT_NOT_FOUND');
  });

  it('shows the offline message when paused with nothing cached', () => {
    const html = render(fakeQuery({ fetchStatus: 'paused' }));

    expect(html).toContain('You&#x27;re offline.');
    expect(html).toContain('Try again');
  });

  it('shows a generic error for other failures', () => {
    const html = render(
      fakeQuery({ status: 'error', fetchStatus: 'idle', error: new TypeError('Failed to fetch') }),
    );

    expect(html).toContain('We can&#x27;t reach Séréndeva right now.');
  });

  it('shows the name, status, readable details and the photo with alt text', () => {
    const html = render(
      fakeQuery({
        ...loaded,
        data: fakeGarment({ processedImageUrl: 'https://cdn.example/signed.png' }),
      }),
    );

    expect(html).toMatch(/<h1[^>]*>Linen shirt<\/h1>/);
    expect(html).toContain('Ready');
    expect(html).toContain('Casual');
    expect(html).toContain('alt="Linen shirt"');
  });

  it('falls back to a placeholder when there is no photo, and to a plain name when unnamed', () => {
    const html = render(fakeQuery({ ...loaded, data: fakeGarment({ name: null }) }));

    expect(html).toContain('Untitled garment');
    expect(html).not.toContain('<img');
  });
});
