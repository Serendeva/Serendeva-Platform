import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';

const SEARCH_LABEL = 'Search your wardrobe';
const DEBOUNCE_MS = 300;

async function press(name: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name }));
}

/** Types into the search box the way a keyboard does: the whole text so far, each time. */
async function type(text: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText(SEARCH_LABEL), text);
}

/** The pause after typing, which is when the search is sent. */
async function pauseTyping(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(DEBOUNCE_MS);
  });
}

function listRequests(backend: FakeBackend) {
  return backend.requests('GET', '/wardrobe/garments');
}

function lastQuery(backend: FakeBackend): URLSearchParams {
  const last = listRequests(backend).at(-1);
  if (!last) throw new Error('the wardrobe was never requested');
  return last.query;
}

/** Waits until the latest wardrobe request carries these values (`null` = absent). */
async function expectSent(
  backend: FakeBackend,
  expected: Record<string, string | null>,
): Promise<void> {
  await waitFor(() => {
    for (const [name, value] of Object.entries(expected)) {
      expect(lastQuery(backend).get(name)).toBe(value);
    }
  });
}

/** The names of the garments listed, in order (an unnamed one reads "Untitled item"). */
function listedNames(): string[] {
  // Only a garment's description has a comma: "Navy Blazer, Outerwear".
  return screen
    .getAllByRole('button', { name: /, / })
    .map(card => String(card.props.accessibilityLabel).split(',')[0] ?? '');
}

/** Opens the app on the wardrobe, then takes over the clock: only the search pause is timed. */
async function openWardrobe(
  options: Parameters<typeof renderSignedInApp>[0] = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp(options);
  await screen.findByRole('button', { name: /^Blue Oxford Shirt|^Shirt 1,/ });
  jest.useFakeTimers();
  return backend;
}

async function chooseSort(label: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name: /^Sort: / }));
  await fireEvent.press(await screen.findByRole('radio', { name: label }));
}

describe('finding a garment', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('searching', () => {
    it('asks once when the typing pauses, not on every key', async () => {
      const backend = await openWardrobe();
      const before = listRequests(backend).length;

      expect(screen.getByLabelText(SEARCH_LABEL).props.maxLength).toBe(60);
      // The last text has stray spaces and capitals: the term sent is trimmed.
      for (const text of ['l', 'li', 'lin', 'line', '  Linen ']) {
        await type(text);
        await act(async () => {
          jest.advanceTimersByTime(DEBOUNCE_MS - 100);
        });
      }
      expect(listRequests(backend)).toHaveLength(before);

      await pauseTyping();

      await expectSent(backend, { search: 'Linen' });
      expect(listRequests(backend)).toHaveLength(before + 1);
      expect(await screen.findByText('1 found')).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'White Linen Shirt, Tops' }),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Indigo Slim Jeans')).toBeNull();
    });

    it('sends nothing for a blank box, and drops the term when the box is cleared', async () => {
      const backend = await openWardrobe();
      const before = listRequests(backend).length;

      await type('   ');
      await pauseTyping();
      expect(listRequests(backend)).toHaveLength(before);

      await type('linen');
      await pauseTyping();
      await expectSent(backend, { search: 'linen' });

      await press('Clear search');

      // All of it again, from what was already fetched: no request with an empty term.
      expect(await screen.findByText('14 pieces')).toBeOnTheScreen();
      expect(screen.getByLabelText(SEARCH_LABEL).props.value).toBe('');
      expect(
        listRequests(backend).map(request => request.query.get('search')),
      ).not.toContain('');
    });

    it('narrows within the category and favourites in the same request', async () => {
      const backend = await openWardrobe();
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Tops, 4' }),
      );
      await press('Favourites');

      await type('oxford');
      await pauseTyping();

      await expectSent(backend, { search: 'oxford' });
      const query = lastQuery(backend);
      expect(query.get('category')).toBe('TOP');
      expect(query.get('isFavorite')).toBe('true');
      expect(
        await screen.findByRole('button', {
          name: 'Blue Oxford Shirt, Tops, favourite',
        }),
      ).toBeOnTheScreen();
    });

    it('treats % as the character it is, and says when nothing matches, with a way back', async () => {
      const backend = await openWardrobe();

      await type('%');
      await pauseTyping();

      expect(await screen.findByText('No matches for “%”')).toBeOnTheScreen();
      expect(lastQuery(backend).get('search')).toBe('%');
      expect(
        screen.getByText('Try another word, or clear the search.'),
      ).toBeOnTheScreen();
      // One primary action here: the empty state's, not the floating Add garment.
      expect(screen.queryByRole('button', { name: 'Add garment' })).toBeNull();

      // The box has its own clear control with the same name; the empty state's comes last.
      const clears = screen.getAllByRole('button', { name: 'Clear search' });
      await fireEvent.press(
        clears[clears.length - 1] as (typeof clears)[number],
      );

      expect(
        await screen.findByRole('button', { name: /^Blue Oxford Shirt/ }),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText(SEARCH_LABEL).props.value).toBe('');
      expect(
        screen.getByRole('button', { name: 'Add garment' }),
      ).toBeOnTheScreen();
    });

    it('hides the category totals while searching, because they count the whole wardrobe', async () => {
      await openWardrobe();
      expect(screen.getByRole('tab', { name: 'Tops, 4' })).toBeOnTheScreen();

      await type('linen');
      await pauseTyping();

      await screen.findByText('1 found');
      expect(screen.getByRole('tab', { name: 'Tops' })).toBeOnTheScreen();
      expect(screen.queryByRole('tab', { name: 'Tops, 4' })).toBeNull();

      await press('Clear search');
      expect(
        await screen.findByRole('tab', { name: 'Tops, 4' }),
      ).toBeOnTheScreen();
    });

    it('keeps the rows on screen, with no loading skeleton, while the new search is on its way', async () => {
      const backend = await openWardrobe();
      const release = backend.hold('GET /wardrobe/garments');

      await type('linen');
      await pauseTyping();

      await waitFor(() =>
        expect(
          screen.getByTestId('wardrobe-list').props.accessibilityState,
        ).toEqual({ busy: true }),
      );
      expect(screen.queryByLabelText('Loading your wardrobe')).toBeNull();
      expect(
        screen.getByRole('button', { name: /^Indigo Slim Jeans/ }),
      ).toBeOnTheScreen();

      await act(async () => release());

      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: /^Indigo Slim Jeans/ }),
        ).toBeNull(),
      );
      expect(
        screen.getByTestId('wardrobe-list').props.accessibilityState,
      ).toEqual({
        busy: false,
      });
    });

    it('shows the load error, not another search’s rows, when the new search cannot be fetched', async () => {
      const backend = await openWardrobe();
      backend.fail('GET /wardrobe/garments', 'network');

      await type('linen');
      await pauseTyping();

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /^Indigo Slim/ })).toBeNull();
      // No count of the whole wardrobe beside a search that has no answer.
      expect(screen.queryByText('14 pieces')).toBeNull();

      await press('Try again');
      expect(await screen.findByText('1 found')).toBeOnTheScreen();
    });

    it('keeps the rows, and says so, when a refresh of the same list fails', async () => {
      const backend = await openWardrobe();
      backend.fail('GET /wardrobe/garments', 'network');

      await act(async () => {
        await screen
          .getByTestId('wardrobe-list')
          .props.refreshControl.props.onRefresh();
      });

      expect(
        await screen.findByText('Couldn’t refresh. Showing earlier results.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: /^Indigo Slim Jeans/ }),
      ).toBeOnTheScreen();

      await press('Try again');
      await waitFor(() =>
        expect(
          screen.queryByText('Couldn’t refresh. Showing earlier results.'),
        ).toBeNull(),
      );
    });

    it('does not apply a term that was cleared when the box is refilled before the pause ends', async () => {
      const backend = await openWardrobe();
      await type('linen');
      await pauseTyping();
      await screen.findByText('1 found');

      await press('Clear search');
      await type('x');

      // The old term must not come back while the new one waits for its pause. (Read at once:
      // an awaiting query would move the fake clock past the pause.)
      expect(screen.getByText('14 pieces')).toBeOnTheScreen();
      expect(screen.queryByText('1 found')).toBeNull();
      await pauseTyping();
      await expectSent(backend, { search: 'x' });
    });

    it('says it is searching, and never "no matches", until the answer for the new term is in', async () => {
      const backend = await openWardrobe();
      await type('zzz');
      await pauseTyping();
      await screen.findByText('No matches for “zzz”');
      const release = backend.hold('GET /wardrobe/garments');

      await type('linen');
      await pauseTyping();

      await waitFor(() =>
        expect(screen.getByText('Searching…')).toBeOnTheScreen(),
      );
      expect(screen.queryByText(/No matches for/)).toBeNull();

      await act(async () => release());
      expect(await screen.findByText('1 found')).toBeOnTheScreen();
    });

    it('shows the load error, not a lying "no matches", when the search that follows an empty one fails', async () => {
      const backend = await openWardrobe();
      await type('zzz');
      await pauseTyping();
      await screen.findByText('No matches for “zzz”');
      backend.fail('GET /wardrobe/garments', 'network');

      await type('linen');
      await pauseTyping();

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/No matches for/)).toBeNull();
    });
  });

  describe('sorting', () => {
    it('shows the load error, not the rows in another order, when a new order cannot be fetched', async () => {
      const backend = await openWardrobe();
      backend.fail('GET /wardrobe/garments', 'network');

      await chooseSort('Most worn');

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /^Indigo Slim/ })).toBeNull();
    });

    it('opens a sheet that ticks the current order, and closes it on a pick', async () => {
      await openWardrobe();

      await press('Sort: Newest');

      expect(
        await screen.findByRole('header', { name: 'Sort by' }),
      ).toBeOnTheScreen();
      expect(screen.getAllByRole('radio')).toHaveLength(8);
      expect(
        screen.getByRole('radio', { name: 'Newest added' }),
      ).toBeSelected();

      await fireEvent.press(screen.getByRole('radio', { name: 'Most worn' }));

      await waitFor(() => expect(screen.queryByText('Sort by')).toBeNull());
      expect(
        screen.getByRole('button', { name: 'Sort: Most worn' }),
      ).toBeOnTheScreen();
    });

    it('sends the key and direction of each order', async () => {
      const backend = await openWardrobe();
      const expected: [string, string | null, string | null][] = [
        ['Oldest first', 'createdAt', 'asc'],
        ['Most worn', 'wearCount', 'desc'],
        ['Least worn', 'wearCount', 'asc'],
        ['Recently worn', 'lastWornAt', 'desc'],
        ['Not worn for longest', 'lastWornAt', 'asc'],
        ['Name A to Z', 'name', 'asc'],
        ['Name Z to A', 'name', 'desc'],
        // Back to the order the API applies when none is asked for.
        ['Newest added', null, null],
      ];

      for (const [label, sort, order] of expected) {
        await chooseSort(label);
        if (sort === null) continue;
        await waitFor(() => {
          expect(lastQuery(backend).get('sort')).toBe(sort);
          expect(lastQuery(backend).get('order')).toBe(order);
        });
      }

      // The API's own order is asked for by sending nothing, so it was served from what was
      // fetched at the start: no request ever carried it.
      expect(
        listRequests(backend).some(
          request =>
            request.query.get('sort') === 'createdAt' &&
            request.query.get('order') === 'desc',
        ),
      ).toBe(false);
      expect(
        screen.getByRole('button', { name: 'Sort: Newest' }),
      ).toBeOnTheScreen();
    });

    it('orders the rows, never-worn first for "not worn for longest", ties by id, unnamed last by name', async () => {
      await openWardrobe();

      await chooseSort('Not worn for longest');
      await waitFor(() =>
        expect(listedNames().slice(0, 4)).toEqual([
          'Striped Polo',
          'Untitled item',
          // All worn on the same day: the rest follow in id order, not seed order.
          'Navy Blazer',
          'Camel Wool Coat',
        ]),
      );

      await chooseSort('Name A to Z');
      await waitFor(() =>
        expect(listedNames().slice(0, 2)).toEqual([
          'Black Crew Tee',
          'Blue Oxford Shirt',
        ]),
      );
    });

    it('keeps the order when the category changes', async () => {
      const backend = await openWardrobe();
      await chooseSort('Most worn');

      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Tops, 4' }),
      );

      await expectSent(backend, { category: 'TOP' });
      expect(lastQuery(backend).get('sort')).toBe('wearCount');
      expect(lastQuery(backend).get('order')).toBe('desc');
      await waitFor(() =>
        expect(listedNames().slice(0, 3)).toEqual([
          'Black Crew Tee',
          'Blue Oxford Shirt',
          'White Linen Shirt',
        ]),
      );
    });
  });

  describe('filtering', () => {
    it('shows the load error, not the rows of another filter, when a new filter cannot be fetched', async () => {
      const backend = await openWardrobe();
      backend.fail('GET /wardrobe/garments', 'network');

      await press('Filter');
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Formal' }),
      );
      await press('Show results');

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: /^Indigo Slim/ })).toBeNull();
    });

    it('shows no count until something is chosen, then how many choices are active', async () => {
      await openWardrobe();
      expect(screen.getByRole('button', { name: 'Filter' })).toBeOnTheScreen();

      await press('Filter');
      expect(
        await screen.findByRole('header', { name: 'Filter' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(
          'Season filters work on the season you set; it isn’t shown on items yet.',
        ),
      ).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Formal' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Winter' }));
      await press('Show results');

      await waitFor(() => expect(screen.queryByText('Season')).toBeNull());
      expect(
        screen.getByRole('button', { name: 'Filter: 2 active' }),
      ).toBeOnTheScreen();
    });

    it('sends the style and the season, and lists what matches both', async () => {
      const backend = await openWardrobe();

      await press('Filter');
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Formal' }),
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Winter' }));
      await press('Show results');

      await waitFor(() => {
        expect(lastQuery(backend).get('style')).toBe('FORMAL');
        expect(lastQuery(backend).get('season')).toBe('WINTER');
      });
      await waitFor(() =>
        expect(listedNames()).toEqual([
          'Charcoal Trousers',
          'Brown Derby Shoes',
        ]),
      );
      expect(await screen.findByText('2 found')).toBeOnTheScreen();
    });

    it('lets a chosen style be tapped again to clear it, and clears the rest from "Clear filters"', async () => {
      await openWardrobe();
      await press('Filter');
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Formal' }),
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Winter' }));
      // Tapping the chosen one again clears it.
      await fireEvent.press(screen.getByRole('button', { name: 'Formal' }));
      await press('Close');
      await press('Filter: 1 active');

      await press('Clear filters');
      await press('Show results');

      await waitFor(() => expect(screen.queryByText('Season')).toBeNull());
      expect(screen.getByRole('button', { name: 'Filter' })).toBeOnTheScreen();
      expect(await screen.findByText('14 pieces')).toBeOnTheScreen();
      expect(listedNames()).toContain('Indigo Slim Jeans');
    });

    it('says so when nothing matches the filters, and clears them from there', async () => {
      await openWardrobe();
      await press('Filter');
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Sporty' }),
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Winter' }));
      await press('Show results');

      expect(
        await screen.findByText('Nothing matches these filters'),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Add garment' })).toBeNull();

      await press('Clear filters');

      expect(
        await screen.findByRole('button', { name: /^Blue Oxford Shirt/ }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Add garment' }),
      ).toBeOnTheScreen();
    });
  });
});
