import { setApiAuthHandlers } from '../../../../src/core/api/client';
import { wardrobeApi } from '../../../../src/features/wardrobe/api/wardrobe.api';
import {
  isInProgress,
  pollWhileProcessing,
  PROCESSING_POLL_MS,
} from '../../../../src/features/wardrobe/hooks/useWardrobe';
import {
  call,
  headersOf,
  mockFetch,
  ok,
  respond,
  type FetchMock,
} from '../../../helpers/http';

describe('wardrobe API', () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = mockFetch();
    setApiAuthHandlers({
      getAccessToken: () => 'access-1',
      refreshAccessToken: async () => null,
    });
  });

  describe('list', () => {
    const pagination = { page: 2, pageSize: 30, total: 45, totalPages: 2 };

    it('requests one page with the filters as query parameters', async () => {
      fetchMock.mockResolvedValue(ok([{ id: 'gar_1' }], { pagination }));

      const page = await wardrobeApi.list(
        { category: 'TOP', favoritesOnly: true },
        2,
      );

      const url = new URL(call(fetchMock).url);
      expect(url.pathname).toBe('/api/v1/wardrobe/garments');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        category: 'TOP',
        isFavorite: 'true',
        page: '2',
        pageSize: '30',
      });
      expect(page).toEqual({ items: [{ id: 'gar_1' }], pagination });
    });

    it('sends no favourite filter at all rather than isFavorite=false', async () => {
      fetchMock.mockResolvedValue(ok([], { pagination }));
      await wardrobeApi.list({ favoritesOnly: false }, 1);
      expect(new URL(call(fetchMock).url).searchParams.has('isFavorite')).toBe(
        false,
      );
    });
  });

  describe('list search, filters and sort', () => {
    const pagination = { page: 1, pageSize: 30, total: 0, totalPages: 1 };

    it('sends the search, style, season and sort the filter carries', async () => {
      fetchMock.mockResolvedValue(ok([], { pagination }));

      await wardrobeApi.list(
        {
          search: 'linen',
          style: 'CASUAL',
          season: 'SUMMER',
          sort: 'wearCount',
          order: 'asc',
        },
        1,
      );

      expect(
        Object.fromEntries(new URL(call(fetchMock).url).searchParams),
      ).toEqual({
        search: 'linen',
        style: 'CASUAL',
        season: 'SUMMER',
        sort: 'wearCount',
        order: 'asc',
        page: '1',
        pageSize: '30',
      });
    });

    it('leaves out a search that is empty, because the API refuses an empty one', async () => {
      fetchMock.mockResolvedValue(ok([], { pagination }));

      await wardrobeApi.list({ search: '' }, 1);
      await wardrobeApi.list({ search: '   ' }, 1);

      for (const index of [0, 1]) {
        expect(
          new URL(call(fetchMock, index).url).searchParams.has('search'),
        ).toBe(false);
      }
    });

    it('sends a term with spaces and symbols as one encoded value', async () => {
      fetchMock.mockResolvedValue(ok([], { pagination }));

      await wardrobeApi.list({ search: '100% linen & co' }, 1);

      const url = new URL(call(fetchMock).url);
      expect(url.searchParams.getAll('search')).toEqual(['100% linen & co']);
    });
  });

  describe('create', () => {
    it('uploads the photo as a multipart file part plus the chosen fields', async () => {
      fetchMock.mockResolvedValue(
        respond(202, { success: true, data: { id: 'gar_new' } }),
      );

      await wardrobeApi.create({
        photo: {
          uri: 'file:///cache/p.jpg',
          mimeType: 'image/jpeg',
          fileName: 'garment.jpg',
        },
        name: 'Grey Hoodie',
        category: 'TOP',
        style: 'CASUAL',
      });

      const { url, init } = call(fetchMock);
      expect(new URL(url).pathname).toBe('/api/v1/wardrobe/garments');
      expect(init.method).toBe('POST');
      expect((init.body as unknown as { parts: unknown[] }).parts).toEqual([
        [
          'image',
          {
            uri: 'file:///cache/p.jpg',
            name: 'garment.jpg',
            type: 'image/jpeg',
          },
        ],
        ['name', 'Grey Hoodie'],
        ['category', 'TOP'],
        ['style', 'CASUAL'],
      ]);
      // The runtime must set the multipart Content-Type itself (it carries the boundary).
      expect(headersOf(init)['Content-Type']).toBeUndefined();
    });

    it('sends only the photo when nothing else was chosen', async () => {
      fetchMock.mockResolvedValue(
        respond(202, { success: true, data: { id: 'gar_new' } }),
      );

      await wardrobeApi.create({
        photo: {
          uri: 'file:///cache/p.jpg',
          mimeType: 'image/jpeg',
          fileName: 'garment.jpg',
        },
      });

      const parts = (
        call(fetchMock).init.body as unknown as { parts: [string, unknown][] }
      ).parts;
      expect(parts.map(([name]) => name)).toEqual(['image']);
    });
  });

  it('sets a favourite with a PATCH of just that field', async () => {
    fetchMock.mockResolvedValue(ok({ id: 'gar_1', isFavorite: true }));

    await wardrobeApi.setFavorite('gar_1', true);

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/wardrobe/garments/gar_1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ isFavorite: true });
  });

  it('updates with a PATCH of exactly the changes given', async () => {
    fetchMock.mockResolvedValue(ok({ id: 'gar_1', name: 'Navy Shirt' }));

    await wardrobeApi.update('gar_1', { name: 'Navy Shirt' });

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/wardrobe/garments/gar_1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Navy Shirt' });
  });

  it('deletes, accepting the 204 with no body', async () => {
    fetchMock.mockResolvedValue(respond(204));
    await expect(wardrobeApi.remove('gar_1')).resolves.toBeUndefined();
    expect(call(fetchMock).init.method).toBe('DELETE');
  });

  it('escapes an id before putting it in the path', async () => {
    fetchMock.mockResolvedValue(ok({}));
    await wardrobeApi.get('a/b?c');
    expect(call(fetchMock).url).toMatch(/\/wardrobe\/garments\/a%2Fb%3Fc$/);
  });

  it('reads the closet insights from the analysis route, with no query', async () => {
    const analysis = { totalCount: 0, readyCount: 0, mostWorn: [] };
    fetchMock.mockResolvedValue(ok(analysis));

    await expect(wardrobeApi.analysis()).resolves.toEqual(analysis);

    const { url, init } = call(fetchMock);
    expect(new URL(url).pathname).toBe('/api/v1/wardrobe/analysis');
    expect(new URL(url).search).toBe('');
    expect(init.method ?? 'GET').toBe('GET');
  });
});

describe('polling while photos are analysed', () => {
  it('treats UPLOADING and PROCESSING as still in progress', () => {
    expect(isInProgress({ status: 'UPLOADING' })).toBe(true);
    expect(isInProgress({ status: 'PROCESSING' })).toBe(true);
    expect(isInProgress({ status: 'READY' })).toBe(false);
    expect(isInProgress({ status: 'FAILED' })).toBe(false);
  });

  it('polls only while something shown is still in progress', () => {
    expect(
      pollWhileProcessing([{ status: 'READY' }, { status: 'PROCESSING' }]),
    ).toBe(PROCESSING_POLL_MS);
    expect(
      pollWhileProcessing([{ status: 'READY' }, { status: 'FAILED' }]),
    ).toBe(false);
    expect(pollWhileProcessing([])).toBe(false);
    expect(pollWhileProcessing(undefined)).toBe(false);
  });
});
