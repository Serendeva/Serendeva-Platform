import { ApiClientError } from '@serendeva/api-client';
import {
  mockWardrobe,
  mockWardrobeControls,
} from '../../../../src/features/wardrobe/api/wardrobe.mock';

// The mock stands in for the API while the screens are built, so it has to behave like one:
// same shapes, same filtering, same error type.
describe('mock wardrobe data source', () => {
  it('lists the seeded wardrobe', async () => {
    const garments = await mockWardrobe.list();
    expect(garments).toHaveLength(14);
    expect(garments.map(g => g.status)).toEqual(
      expect.arrayContaining(['READY', 'PROCESSING', 'FAILED']),
    );
  });

  it('filters by category and by favourites, together or apart', async () => {
    const tops = await mockWardrobe.list({ category: 'TOP' });
    expect(tops.map(g => g.name)).toEqual([
      'Blue Oxford Shirt',
      'White Linen Shirt',
      'Black Crew Tee',
      'Striped Polo',
    ]);

    const favourites = await mockWardrobe.list({ favoritesOnly: true });
    expect(favourites.map(g => g.name)).toEqual([
      'Blue Oxford Shirt',
      'Indigo Slim Jeans',
      'Emerald Wrap Dress',
    ]);

    const favouriteTops = await mockWardrobe.list({
      category: 'TOP',
      favoritesOnly: true,
    });
    expect(favouriteTops.map(g => g.name)).toEqual(['Blue Oxford Shirt']);
  });

  it('leaves a not-yet-categorised upload out of every category tab', async () => {
    const all = await mockWardrobe.list();
    const uncategorised = all.filter(g => g.category === null);
    expect(uncategorised).toHaveLength(1);
    expect(uncategorised[0]?.status).toBe('PROCESSING');
  });

  it('reports totals per category that match the lists', async () => {
    const stats = await mockWardrobe.stats();
    expect(stats.totalCount).toBe(14);
    expect(stats.byCategory).toEqual({
      TOP: 4,
      BOTTOM: 2,
      DRESS: 1,
      OUTERWEAR: 2,
      FOOTWEAR: 2,
      ACCESSORY: 1,
      ACTIVEWEAR: 1,
    });
    // Nothing in INNERWEAR, so the "empty category" state has something to show.
    expect(stats.byCategory.INNERWEAR).toBeUndefined();
  });

  it('gets one garment, and fails like the API for an unknown id', async () => {
    await expect(mockWardrobe.get('gar_oxford')).resolves.toMatchObject({
      name: 'Blue Oxford Shirt',
      primaryColor: '#4A90D9',
    });

    const error = await mockWardrobe.get('gar_nope').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ code: 'GARMENT_NOT_FOUND', status: 404 });
  });

  it('adds a new garment at the top, still being processed', async () => {
    const created = await mockWardrobe.create({
      name: 'Grey Hoodie',
      category: 'TOP',
    });

    expect(created).toMatchObject({
      name: 'Grey Hoodie',
      category: 'TOP',
      status: 'PROCESSING',
    });
    const garments = await mockWardrobe.list();
    expect(garments[0]).toEqual(created);
    expect((await mockWardrobe.stats()).byCategory.TOP).toBe(5);
  });

  it('leaves category empty when it is to be detected from the photo', async () => {
    const created = await mockWardrobe.create({ name: 'Mystery item' });
    expect(created.category).toBeNull();
  });

  it('sets and clears a favourite', async () => {
    await expect(
      mockWardrobe.setFavorite('gar_linen', true),
    ).resolves.toMatchObject({
      isFavorite: true,
    });
    expect(
      (await mockWardrobe.list({ favoritesOnly: true })).map(g => g.id),
    ).toContain('gar_linen');

    await mockWardrobe.setFavorite('gar_linen', false);
    expect(
      (await mockWardrobe.list({ favoritesOnly: true })).map(g => g.id),
    ).not.toContain('gar_linen');
  });

  describe('scenarios', () => {
    it('empty: an account with no garments', async () => {
      mockWardrobeControls.setScenario('empty');
      await expect(mockWardrobe.list()).resolves.toEqual([]);
      await expect(mockWardrobe.stats()).resolves.toEqual({
        totalCount: 0,
        byCategory: {},
      });
    });

    it('error: fails with the same error type the real client throws when offline', async () => {
      mockWardrobeControls.setScenario('error');
      const error = await mockWardrobe.list().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({ code: 'NETWORK_ERROR' });
    });

    it('loading: never answers', async () => {
      mockWardrobeControls.setScenario('loading');
      const settled = jest.fn();
      void mockWardrobe.list().then(settled, settled);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(settled).not.toHaveBeenCalled();
    });

    it('reset: restores the seeded wardrobe and the default scenario', async () => {
      await mockWardrobe.create({ name: 'Temporary' });
      mockWardrobeControls.setScenario('empty');

      mockWardrobeControls.reset();

      expect(mockWardrobeControls.getScenario()).toBe('populated');
      expect(await mockWardrobe.list()).toHaveLength(14);
    });
  });
});
