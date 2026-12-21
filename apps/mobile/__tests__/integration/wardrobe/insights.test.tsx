import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import type { Garment } from '../../../src/features/wardrobe/types';
import {
  queryClient,
  shouldRetryQuery,
} from '../../../src/core/infrastructure/cache/queryClient';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

const ANALYSIS = 'GET /wardrobe/analysis';
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number): string =>
  new Date(Date.now() - days * DAY_MS).toISOString();

function piece(
  id: string,
  name: string,
  category: Garment['category'],
  style: Garment['style'],
  wearCount: number,
  lastWornDaysAgo: number | null,
  extra: Partial<Garment> = {},
): Garment {
  return {
    id,
    name,
    category,
    style,
    primaryColor: '#888888',
    processedImageUrl: null,
    thumbnailUrl: null,
    wearCount,
    lastWornAt: lastWornDaysAgo === null ? null : daysAgo(lastWornDaysAgo),
    isFavorite: false,
    status: 'READY',
    ...extra,
  };
}

/**
 * Twelve garments, newest first, with worn dates counted from now: ten ready (three favourites,
 * four worn within 30 days, three never worn, one with no category or style), one still being
 * analysed and one that failed.
 */
function closet(): Garment[] {
  return [
    piece('gar_oxford', 'Blue Oxford Shirt', 'TOP', 'SMART_CASUAL', 12, 2, {
      isFavorite: true,
    }),
    piece('g_linen', 'White Linen Shirt', 'TOP', 'CASUAL', 7, 5),
    piece('g_tee', 'Black Crew Tee', 'TOP', 'CASUAL', 21, 1, {
      isFavorite: true,
    }),
    piece('g_jeans', 'Indigo Slim Jeans', 'BOTTOM', 'CASUAL', 30, 3, {
      isFavorite: true,
    }),
    piece('g_trousers', 'Charcoal Trousers', 'BOTTOM', 'FORMAL', 9, 45),
    piece('g_dress', 'Emerald Wrap Dress', 'DRESS', 'FORMAL', 3, 60),
    piece('g_scarf', 'Silk Scarf', 'ACCESSORY', null, 2, 40),
    piece('g_coat', 'Camel Wool Coat', 'OUTERWEAR', 'SMART_CASUAL', 0, null),
    piece('g_derby', 'Brown Derby Shoes', 'FOOTWEAR', 'FORMAL', 0, null),
    piece('g_mystery', 'Grey Layer', null, null, 0, null),
    piece('g_busy', 'Green Parka', null, null, 0, null, {
      status: 'PROCESSING',
    }),
    piece('g_broken', 'Torn Top', null, null, 0, null, { status: 'FAILED' }),
  ];
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function openInsights(
  options: Parameters<typeof renderSignedInApp>[0] = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({ garments: closet(), ...options });
  await press('Wardrobe insights');
  await screen.findByRole('header', { name: 'Insights' });
  return backend;
}

const analysisReads = (backend: FakeBackend) =>
  backend.requests('GET', '/wardrobe/analysis');

/** The accessible names of the buttons in a shelf, left to right. */
function shelf(testID: string): string[] {
  return within(screen.getByTestId(testID))
    .getAllByRole('button')
    .map(button => String(button.props.accessibilityLabel));
}

/** The rows of a ranked list, top to bottom, as a screen reader reads them. */
function rows(testID: string): string[] {
  return within(screen.getByTestId(testID))
    .getAllByLabelText(/, \d+ pieces?$/)
    .map(row => String(row.props.accessibilityLabel));
}

async function pullToRefresh(): Promise<void> {
  await act(async () => {
    screen
      .getByTestId('insights-scroll')
      .props.refreshControl.props.onRefresh();
  });
}

/** Lets the clock run on with the screen left open: only a poll or a retry would ask again. */
async function passMinutes(minutes: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(minutes * 60_000);
  });
}

/** Retries are off in every test (jest.setup); this puts the app's own policy back for one. */
function retryAsTheAppDoes(retry: boolean | typeof shouldRetryQuery): void {
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { ...queryClient.getDefaultOptions().queries, retry },
  });
}

describe('closet insights', () => {
  afterEach(() => {
    jest.useRealTimers();
    retryAsTheAppDoes(false);
  });

  describe('getting there', () => {
    it('opens from the Wardrobe header and goes back to it', async () => {
      const backend = await openInsights();

      expect(screen.getByText('How you use your wardrobe')).toBeOnTheScreen();
      expect(analysisReads(backend)).toHaveLength(1);

      await press('Back');
      expect(
        await screen.findByRole('button', { name: 'Wardrobe insights' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });
  });

  describe('the summary', () => {
    it('shows how many pieces, favourites and recent wears, counting only what is ready', async () => {
      await openInsights();

      expect(await screen.findByLabelText('Pieces, 12')).toBeOnTheScreen();
      expect(screen.getByLabelText('Favourites, 3')).toBeOnTheScreen();
      expect(
        screen.getByLabelText('Worn in 30 days, 4 of 10'),
      ).toBeOnTheScreen();
    });

    it('says how many pieces are left out because they are not ready', async () => {
      await openInsights();

      expect(
        await screen.findByText(
          '2 pieces are still being prepared or couldn’t be processed, so they aren’t counted.',
        ),
      ).toBeOnTheScreen();
    });

    it('has no such note when every piece is ready', async () => {
      await openInsights({ garments: closet().slice(0, 10) });

      await screen.findByLabelText('Pieces, 10');
      expect(screen.queryByText(/aren’t counted|isn’t counted/)).toBeNull();
    });
  });

  describe('not worn lately', () => {
    it('counts what has sat unworn and what was never worn, and lists the forgotten pieces', async () => {
      await openInsights();

      expect(
        await screen.findByText('6 pieces not worn in 30 days'),
      ).toBeOnTheScreen();
      expect(screen.getByText('3 never worn')).toBeOnTheScreen();
      // Never worn first (oldest upload first), then the longest unworn.
      expect(shelf('shelf-forgotten')).toEqual([
        'Grey Layer, Never worn',
        'Brown Derby Shoes, Never worn',
        'Camel Wool Coat, Never worn',
        expect.stringMatching(/^Emerald Wrap Dress, Last worn /),
        expect.stringMatching(/^Charcoal Trousers, Last worn /),
        expect.stringMatching(/^Silk Scarf, Last worn /),
      ]);
    });

    it('opens a piece from the shelf', async () => {
      await openInsights();

      await fireEvent.press(
        await screen.findByRole('button', {
          name: 'Camel Wool Coat, Never worn',
        }),
      );

      expect(
        await screen.findByRole('header', { name: 'Camel Wool Coat' }),
      ).toBeOnTheScreen();
    });

    it('is left out when everything was worn lately', async () => {
      await openInsights({
        garments: [
          piece('g_a', 'Worn Tee', 'TOP', 'CASUAL', 4, 1),
          piece('g_b', 'Worn Jeans', 'BOTTOM', 'CASUAL', 2, 10),
        ],
      });

      await screen.findByLabelText('Pieces, 2');
      expect(screen.queryByText('Not worn lately')).toBeNull();
      expect(screen.queryByTestId('shelf-forgotten')).toBeNull();
    });
  });

  describe('most worn', () => {
    it('lists the five most worn, most first, with how many times', async () => {
      await openInsights();

      await screen.findByLabelText('Pieces, 12');
      expect(shelf('shelf-most-worn')).toEqual([
        'Indigo Slim Jeans, Worn 30 times',
        'Black Crew Tee, Worn 21 times',
        'Blue Oxford Shirt, Worn 12 times',
        'Charcoal Trousers, Worn 9 times',
        'White Linen Shirt, Worn 7 times',
      ]);
    });

    it('invites a first wear when nothing has been worn yet, and still lists what is unworn', async () => {
      await openInsights({
        garments: [
          piece('g_a', 'Fresh Tee', 'TOP', 'CASUAL', 0, null),
          piece('g_b', 'Fresh Jeans', 'BOTTOM', 'CASUAL', 0, null),
        ],
      });

      expect(
        await screen.findByText(
          'Nothing worn yet. Mark an outfit as worn and it will appear here.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('shelf-most-worn')).toBeNull();
      expect(
        screen.getByText('2 pieces not worn in 30 days'),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('shelf-forgotten')).toBeOnTheScreen();
    });
  });

  describe('by category and by style', () => {
    it('ranks categories, most pieces first, and names pieces that have none', async () => {
      await openInsights();

      await screen.findByLabelText('Pieces, 12');
      expect(rows('bars-category')).toEqual([
        'Tops, 3 pieces',
        'Bottoms, 2 pieces',
        'Accessories, 1 piece',
        'Dresses, 1 piece',
        'Footwear, 1 piece',
        'Outerwear, 1 piece',
        'Not sorted yet, 1 piece',
      ]);
    });

    it('ranks styles the same way, with "No style yet" after a tie', async () => {
      await openInsights();

      await screen.findByLabelText('Pieces, 12');
      expect(rows('bars-style')).toEqual([
        'Casual, 3 pieces',
        'Formal, 3 pieces',
        'Smart casual, 2 pieces',
        'No style yet, 2 pieces',
      ]);
    });

    it('draws each bar in proportion to the longest', async () => {
      await openInsights();

      await screen.findByLabelText('Pieces, 12');
      const [tops, bottoms] = within(screen.getByTestId('bars-category'))
        .getAllByLabelText(/, \d+ pieces?$/)
        .map(row => within(row).getByTestId('bar-fill').props.style);
      const width = (style: unknown): unknown =>
        (Array.isArray(style) ? style.flat() : [style]).find(
          (part: { width?: unknown }) => part?.width !== undefined,
        )?.width;
      expect(width(tops)).toBe('100%');
      expect(width(bottoms)).toBe('67%');
    });
  });

  describe('when there is little to show', () => {
    it('says so for a closet with nothing in it, and offers to add a piece', async () => {
      await openInsights({ garments: [] });

      expect(await screen.findByText('Nothing to show yet')).toBeOnTheScreen();
      expect(
        screen.getByText('Add a few pieces and we’ll show how you wear them.'),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText(/^Pieces, /)).toBeNull();

      await press('Add garment');
      expect(
        await screen.findByRole('header', { name: 'Add garment' }),
      ).toBeOnTheScreen();
    });

    it('does not show a page of zeros while every piece is still being prepared', async () => {
      await openInsights({
        garments: [
          piece('g_a', 'Busy One', null, null, 0, null, {
            status: 'PROCESSING',
          }),
          piece('g_b', 'Broken One', null, null, 0, null, {
            status: 'FAILED',
          }),
        ],
      });

      expect(
        await screen.findByText('Your pieces are still being prepared'),
      ).toBeOnTheScreen();
      expect(
        screen.getByText('Insights appear once at least one is ready.'),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText(/^Pieces, /)).toBeNull();
      expect(screen.queryByText('Nothing to show yet')).toBeNull();
    });
  });

  describe('pulling down to refresh', () => {
    it('works while every piece is still being prepared, and shows the figures once one is ready', async () => {
      const backend = await openInsights({
        garments: [
          piece('g_a', 'Busy One', null, null, 0, null, {
            status: 'PROCESSING',
          }),
        ],
      });
      await screen.findByText('Your pieces are still being prepared');

      backend.state.garments = [
        piece('g_a', 'Busy One', 'TOP', 'CASUAL', 0, null),
      ];
      await pullToRefresh();

      expect(await screen.findByLabelText('Pieces, 1')).toBeOnTheScreen();
      expect(
        screen.queryByText('Your pieces are still being prepared'),
      ).toBeNull();
    });

    it('works on an empty closet, to pick up a piece added on another device', async () => {
      const backend = await openInsights({ garments: [] });
      await screen.findByText('Nothing to show yet');

      backend.state.garments = [
        piece('g_a', 'Fresh Tee', 'TOP', 'CASUAL', 0, null),
      ];
      await pullToRefresh();

      expect(await screen.findByLabelText('Pieces, 1')).toBeOnTheScreen();
    });

    it('works after a failed load', async () => {
      const backend = await renderSignedInApp({
        garments: closet(),
        prepare: b => b.fail(ANALYSIS, 'network'),
      });
      await press('Wardrobe insights');
      await screen.findByText('Couldn’t load your insights');

      await pullToRefresh();

      expect(await screen.findByLabelText('Pieces, 12')).toBeOnTheScreen();
      expect(analysisReads(backend)).toHaveLength(2);
    });
  });

  describe('loading, errors and the network', () => {
    it('shows the shape of the page while it loads', async () => {
      let release: () => void = () => undefined;
      await renderSignedInApp({
        garments: closet(),
        prepare: backend => {
          release = backend.hold(ANALYSIS);
        },
      });
      await press('Wardrobe insights');

      expect(
        await screen.findByLabelText('Loading your insights'),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText(/^Pieces, /)).toBeNull();

      release();
      expect(await screen.findByLabelText('Pieces, 12')).toBeOnTheScreen();
      expect(screen.queryByLabelText('Loading your insights')).toBeNull();
    });

    it('explains a failed load and tries again on request', async () => {
      const backend = await renderSignedInApp({
        garments: closet(),
        prepare: b =>
          b.fail(ANALYSIS, fail(500, 'INTERNAL_ERROR', 'boom-4471')),
      });
      await press('Wardrobe insights');

      expect(
        await screen.findByText('Couldn’t load your insights'),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/boom-4471|INTERNAL_ERROR|500/)).toBeNull();

      await press('Try again');
      expect(await screen.findByLabelText('Pieces, 12')).toBeOnTheScreen();
      expect(analysisReads(backend)).toHaveLength(2);
    });

    it('asks the person to wait when the API is throttling, and does not keep asking', async () => {
      const backend = await renderSignedInApp({
        garments: closet(),
        prepare: b => b.fail(ANALYSIS, fail(429, 'THROTTLED')),
      });
      // The clock is the test's from here on, so a timer the screen sets up is on it too, and
      // the app's own retry policy is back on: it must not ask a throttled route again.
      jest.useFakeTimers();
      retryAsTheAppDoes(shouldRetryQuery);
      await press('Wardrobe insights');
      await screen.findByText(
        'Too many attempts. Please wait a minute and try again.',
      );

      await passMinutes(3);
      expect(analysisReads(backend)).toHaveLength(1);
    });

    it('explains a lost connection', async () => {
      await renderSignedInApp({
        garments: closet(),
        prepare: b => b.fail(ANALYSIS, 'network'),
      });
      await press('Wardrobe insights');

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
    });

    it('keeps what it showed, and says so, when a refresh fails', async () => {
      const backend = await openInsights();
      await screen.findByLabelText('Pieces, 12');

      backend.fail(ANALYSIS, 'network');
      await pullToRefresh();

      expect(
        await screen.findByText('Showing what we last saw.'),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Pieces, 12')).toBeOnTheScreen();

      await pullToRefresh();
      await waitFor(() =>
        expect(screen.queryByText('Showing what we last saw.')).toBeNull(),
      );
    });

    it('reads once and then leaves it alone: no polling', async () => {
      const backend = await renderSignedInApp({ garments: closet() });
      await screen.findByRole('button', { name: 'Wardrobe insights' });
      jest.useFakeTimers();
      await press('Wardrobe insights');
      await screen.findByLabelText('Pieces, 12');

      await passMinutes(5);
      expect(analysisReads(backend)).toHaveLength(1);
    });
  });

  describe('staying up to date', () => {
    it('reads again after a change made elsewhere in the wardrobe', async () => {
      const backend = await openInsights();
      await screen.findByLabelText('Favourites, 3');
      await press('Back');

      // Favourite a piece from its own screen: it invalidates everything about the wardrobe.
      await fireEvent.press(
        await screen.findByRole('button', { name: /^White Linen Shirt, / }),
      );
      await press('Add to favourites');
      await waitFor(() => expect(backend.requests('PATCH')).toHaveLength(1));
      await press('Back');

      await press('Wardrobe insights');
      expect(await screen.findByLabelText('Favourites, 4')).toBeOnTheScreen();
      expect(analysisReads(backend)).toHaveLength(2);
    });

    it('counts a wear after an outfit is marked as worn', async () => {
      const backend = await openInsights();
      await screen.findByLabelText('Pieces, 12');
      expect(shelf('shelf-most-worn')[2]).toBe(
        'Blue Oxford Shirt, Worn 12 times',
      );
      await press('Back');

      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      const [first] = await screen.findAllByRole('button', {
        name: 'I wore this',
      });
      if (!first) throw new Error('There is no I wore this button');
      await fireEvent.press(first);
      await screen.findByRole('button', { name: 'Worn today' });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Wardrobe' }),
      );

      await press('Wardrobe insights');
      await waitFor(() =>
        expect(shelf('shelf-most-worn')).toContain(
          'Blue Oxford Shirt, Worn 13 times',
        ),
      );
      expect(analysisReads(backend)).toHaveLength(2);
    });
  });
});
