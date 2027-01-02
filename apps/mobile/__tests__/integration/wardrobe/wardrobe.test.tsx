import { File } from 'expo-file-system';
import { queryKeys } from '@serendeva/api-client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking, type AlertButton } from 'react-native';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import type { Garment } from '../../../src/features/wardrobe/types';
import { renderSignedInApp } from '../../helpers/app';
import { seedGarments } from '../../helpers/backend';
import { fail } from '../../helpers/http';
import {
  PREPARED_URI,
  cameraPermission,
  fakeManipulator,
  pickerCancels,
  pickerReturns,
} from '../../helpers/photos';

async function press(name: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name }));
}

/** Tabs gain their counts once the totals have loaded, so wait for the full name. */
async function selectTab(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name }));
}

/** A garment tile/row in the wardrobe, by its spoken description. */
function card(description: string) {
  return screen.findByRole('button', { name: description });
}

/** Confirms the destructive option of the Alert most recently shown. */
async function confirmAlert(alert: jest.SpyInstance): Promise<void> {
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  await act(async () =>
    buttons.find(b => b.style === 'destructive')?.onPress?.(),
  );
}

function manyGarments(count: number): Garment[] {
  const [template] = seedGarments().slice(1);
  if (!template) throw new Error('seed is empty');
  return Array.from({ length: count }, (_, i) => ({
    ...template,
    id: `gar_${i + 1}`,
    name: `Shirt ${i + 1}`,
    isFavorite: false,
  }));
}

// The wardrobe screens in the real App (signed in), over HTTP to a fake backend.
describe('wardrobe', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('browsing', () => {
    it('shows the wardrobe with its piece count and a count on every category tab', async () => {
      await renderSignedInApp();

      expect(await screen.findByText('14 pieces')).toBeOnTheScreen();
      expect(
        await card('Blue Oxford Shirt, Tops, favourite'),
      ).toBeOnTheScreen();
      expect(screen.getByRole('tab', { name: 'All, 14' })).toBeSelected();
      expect(screen.getByRole('tab', { name: 'Tops, 4' })).toBeOnTheScreen();
      expect(
        screen.getByRole('tab', { name: 'Innerwear, 0' }),
      ).toBeOnTheScreen();
    });

    it('shows the state of items that are not ready', async () => {
      await renderSignedInApp();

      expect(
        await card('Untitled item, Uncategorised, Analysing'),
      ).toBeOnTheScreen();
      expect(await card('Striped Polo, Tops, Failed')).toBeOnTheScreen();
      // Each flagged card says its status once, as a badge (the picture adds no caption).
      expect(screen.queryByText('Analysing photo…')).toBeNull();
      expect(screen.getByText('Analysing')).toBeOnTheScreen();
      expect(screen.getByText('Failed')).toBeOnTheScreen();
    });

    it('keeps one Add garment button within reach while browsing', async () => {
      await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');

      expect(
        screen.getAllByRole('button', { name: 'Add garment' }),
      ).toHaveLength(1);
      // It stays when a filter leaves nothing to show but favourites.
      await press('Favourites');
      await selectTab('Outerwear, 2');
      await screen.findByText('No favourites here yet');
      expect(
        screen.getByRole('button', { name: 'Add garment' }),
      ).toBeOnTheScreen();
    });

    it('asks the API for one category from its tab', async () => {
      const backend = await renderSignedInApp();
      await card('Indigo Slim Jeans, Bottoms, favourite');

      await selectTab('Tops, 4');

      // The rows already shown stay until the Tops arrive, so wait for the swap.
      await waitFor(() =>
        expect(screen.queryByText('Indigo Slim Jeans')).toBeNull(),
      );
      expect(await card('Black Crew Tee, Tops')).toBeOnTheScreen();
      const last = backend.requests('GET', '/wardrobe/garments').at(-1);
      expect(last?.query.get('category')).toBe('TOP');
    });

    it('says so when a category has nothing in it, and offers to add', async () => {
      await renderSignedInApp();

      await selectTab('Innerwear, 0');

      expect(await screen.findByText('No innerwear yet')).toBeOnTheScreen();
      await press('Add garment');
      expect(
        await screen.findByText('Lay it flat on a plain surface'),
      ).toBeOnTheScreen();
    });

    it('filters to favourites through the API, combined with the category', async () => {
      const backend = await renderSignedInApp();
      await card('Black Crew Tee, Tops');

      await press('Favourites');

      // The rows already shown stay until the favourites arrive, so wait for the swap.
      await waitFor(() =>
        expect(screen.queryByText('Black Crew Tee')).toBeNull(),
      );
      expect(
        await card('Emerald Wrap Dress, Dresses, favourite'),
      ).toBeOnTheScreen();
      expect(
        backend
          .requests('GET', '/wardrobe/garments')
          .at(-1)
          ?.query.get('isFavorite'),
      ).toBe('true');

      await selectTab('Outerwear, 2');
      expect(
        await screen.findByText('No favourites here yet'),
      ).toBeOnTheScreen();
    });

    it('switches between grid and list, the list adding how often each item is worn', async () => {
      await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');
      expect(screen.queryByText('Worn 12 times')).toBeNull();

      await press('List view');

      expect(await screen.findByText('Worn 12 times')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'List view' })).toBeSelected();
    });
  });

  describe('long wardrobes', () => {
    // The test renderer does no layout, so the list never measures itself and cannot work
    // out that it was scrolled to the end; signal it the way the list itself would.
    const scrollToEnd = async () => {
      await fireEvent(screen.getByTestId('wardrobe-list'), 'endReached', {
        distanceFromEnd: 0,
      });
    };

    it('loads the first 30 items, then the rest on reaching the end', async () => {
      const backend = await renderSignedInApp({ garments: manyGarments(45) });
      await card('Shirt 1, Tops');
      expect(
        backend
          .requests('GET', '/wardrobe/garments')
          .map(r => r.query.get('page')),
      ).toEqual(['1']);

      await scrollToEnd();

      await waitFor(() =>
        expect(
          backend
            .requests('GET', '/wardrobe/garments')
            .map(r => r.query.get('page')),
        ).toEqual(['1', '2']),
      );
      const list = queryClient.getQueryData<{ pages: { items: Garment[] }[] }>(
        queryKeys.wardrobe.list({}),
      );
      expect(list?.pages.flatMap(p => p.items)).toHaveLength(45);
    });

    it('keeps what is loaded when the next page fails, and offers to retry', async () => {
      const backend = await renderSignedInApp({ garments: manyGarments(45) });
      await card('Shirt 1, Tops');
      backend.fail('GET /wardrobe/garments', 'network');

      await scrollToEnd();

      expect(
        await screen.findByRole('button', {
          name: 'Couldn’t load more — try again',
        }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Shirt 1, Tops' }),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Couldn’t load your wardrobe')).toBeNull();

      await press('Couldn’t load more — try again');
      await waitFor(() =>
        expect(
          screen.queryByRole('button', {
            name: 'Couldn’t load more — try again',
          }),
        ).toBeNull(),
      );
    });
  });

  describe('states', () => {
    it('shows placeholders while loading', async () => {
      await renderSignedInApp({
        prepare: backend => backend.fail('GET /wardrobe/garments', 'hang'),
      });

      expect(screen.getByLabelText('Loading your wardrobe')).toBeOnTheScreen();
      expect(screen.queryByText('Blue Oxford Shirt')).toBeNull();
    });

    it('explains a failure and recovers on retry', async () => {
      await renderSignedInApp({
        prepare: backend => backend.fail('GET /wardrobe/garments', 'network'),
      });

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.getByText(/Can't reach Séréndeva/)).toBeOnTheScreen();

      await press('Try again');

      expect(
        await card('Blue Oxford Shirt, Tops, favourite'),
      ).toBeOnTheScreen();
    });

    it('offers only Try again, not a second primary, when the wardrobe cannot load', async () => {
      await renderSignedInApp({
        prepare: backend => backend.fail('GET /wardrobe/garments', 'network'),
      });
      await screen.findByText('Couldn’t load your wardrobe');

      expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(
        1,
      );
      expect(screen.queryByRole('button', { name: 'Add garment' })).toBeNull();
    });

    it('says "1 piece" for a wardrobe of one', async () => {
      const [first] = seedGarments().slice(1);
      if (!first) throw new Error('seed is empty');
      await renderSignedInApp({ garments: [first] });

      expect(await screen.findByText('1 piece')).toBeOnTheScreen();
    });

    it('invites a first item when the wardrobe is empty', async () => {
      await renderSignedInApp({ garments: [] });

      expect(
        await screen.findByText('Your wardrobe is empty'),
      ).toBeOnTheScreen();
      expect(await screen.findByText('0 pieces')).toBeOnTheScreen();
      // The empty state's own action is the only one; a footer button would be a second.
      expect(
        screen.getAllByRole('button', { name: 'Add garment' }),
      ).toHaveLength(1);
    });
  });

  describe('item details', () => {
    it('opens an item and shows what is known about it', async () => {
      await renderSignedInApp();

      await fireEvent.press(await card('Blue Oxford Shirt, Tops, favourite'));

      expect(
        await screen.findByRole('header', { name: 'Blue Oxford Shirt' }),
      ).toBeOnTheScreen();
      expect(screen.getByText('Smart casual')).toBeOnTheScreen();
      expect(screen.getByText('#4A90D9')).toBeOnTheScreen();
      expect(screen.getByText('Worn 12 times')).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Remove from favourites' }),
      ).toBeSelected();
    });

    it('shows only facts the API gives: no fabric, added date or season rows', async () => {
      await renderSignedInApp();

      await fireEvent.press(await card('Blue Oxford Shirt, Tops, favourite'));
      await screen.findByRole('header', { name: 'Blue Oxford Shirt' });

      expect(screen.getByText('Colour')).toBeOnTheScreen();
      expect(screen.getByText('Last worn')).toBeOnTheScreen();
      // GarmentResponse has no fabric, createdAt or season (DESIGN_SYSTEM.md §7.7).
      expect(screen.queryByText('Fabric')).toBeNull();
      expect(screen.queryByText('Added')).toBeNull();
      expect(screen.queryByText('Not recorded yet')).toBeNull();
      expect(screen.queryByText('Season not set')).toBeNull();
    });

    it('holds the item’s place while it loads, with a way back', async () => {
      const backend = await renderSignedInApp();
      const release = backend.hold('GET /wardrobe/garments/gar_blazer');

      await fireEvent.press(await card('Navy Blazer, Outerwear'));

      expect(await screen.findByLabelText('Loading item')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
      release();
      expect(
        await screen.findByRole('header', { name: 'Navy Blazer' }),
      ).toBeOnTheScreen();
    });

    it('saves a favourite to the API and refreshes the wardrobe behind it', async () => {
      const backend = await renderSignedInApp();
      await fireEvent.press(await card('White Linen Shirt, Tops'));
      await screen.findByRole('header', { name: 'White Linen Shirt' });

      await press('Add to favourites');

      expect(
        await screen.findByRole('button', { name: 'Remove from favourites' }),
      ).toBeSelected();
      expect(
        backend.requests('PATCH', '/wardrobe/garments/gar_linen')[0]?.body,
      ).toEqual({
        isFavorite: true,
      });
      await waitFor(() => {
        const list = queryClient.getQueryData<{
          pages: { items: Garment[] }[];
        }>(queryKeys.wardrobe.list({}));
        const linen = list?.pages
          .flatMap(p => p.items)
          .find(g => g.id === 'gar_linen');
        expect(linen?.isFavorite).toBe(true);
      });
    });

    it('removes an item after confirmation and returns to the wardrobe', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await fireEvent.press(await card('Navy Blazer, Outerwear'));
      await screen.findByRole('header', { name: 'Navy Blazer' });

      await press('Delete garment');
      expect(backend.requests('DELETE')).toEqual([]);
      await confirmAlert(alert);

      expect(await screen.findByText('13 pieces')).toBeOnTheScreen();
      expect(
        backend.requests('DELETE', '/wardrobe/garments/gar_blazer'),
      ).toHaveLength(1);
      expect(screen.queryByText('Navy Blazer')).toBeNull();
    });

    it('stays put and explains when removing fails', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await fireEvent.press(await card('Navy Blazer, Outerwear'));
      await screen.findByRole('header', { name: 'Navy Blazer' });
      backend.fail('DELETE /wardrobe/garments/gar_blazer', 'network');

      await press('Delete garment');
      await confirmAlert(alert);

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('header', { name: 'Navy Blazer' }),
      ).toBeOnTheScreen();
    });

    it('explains an item whose photo is still being analysed', async () => {
      await renderSignedInApp();
      await fireEvent.press(
        await card('Untitled item, Uncategorised, Analysing'),
      );

      expect(
        await screen.findByText(/We’re analysing this photo/),
      ).toBeOnTheScreen();
      expect(screen.getByText('Not detected yet')).toBeOnTheScreen();
    });

    it('says an item is gone when the API no longer has it', async () => {
      const backend = await renderSignedInApp();
      const card_ = await card('Silk Scarf, Accessories');
      backend.state.garments = backend.state.garments.filter(
        g => g.id !== 'gar_scarf',
      );

      await fireEvent.press(card_);

      expect(await screen.findByText('This item is gone')).toBeOnTheScreen();
    });
  });

  describe('adding an item', () => {
    async function openAddClothing() {
      const backend = await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');
      await press('Add garment');
      await screen.findByText('Lay it flat on a plain surface');
      return backend;
    }

    it('offers only the photo actions until there is a photo, so nothing can upload without one', async () => {
      const backend = await openAddClothing();

      expect(
        screen.getByRole('button', { name: 'Take photo' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Choose from gallery' }),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Name (optional)')).toBeNull();
      expect(backend.requests('POST', '/wardrobe/garments')).toEqual([]);
    });

    it('uploads a chosen photo with the details, then shows it being analysed', async () => {
      pickerReturns(4032, 3024);
      fakeManipulator(4032, 3024);
      const backend = await openAddClothing();

      await press('Choose from gallery');
      expect(await screen.findByLabelText('Selected photo')).toBeOnTheScreen();
      await fireEvent.changeText(
        screen.getByLabelText('Name (optional)'),
        '  Grey Hoodie ',
      );
      await press('Tops');
      await press('Add garment');

      // Stays on the screen: the upload is listed under "Adding now" and the form is ready for the next.
      expect(
        await screen.findByLabelText('Grey Hoodie, Removing the background…'),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Selected photo')).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
      expect(await card('Grey Hoodie, Tops, Analysing')).toBeOnTheScreen();
      expect(await screen.findByText('15 pieces')).toBeOnTheScreen();
      const upload = backend.requests('POST', '/wardrobe/garments')[0]
        ?.body as {
        parts: [string, unknown][];
      };
      // A File part, not the { uri, name, type } object Expo SDK 57's fetch cannot encode.
      expect(upload.parts).toEqual([
        ['image', expect.any(File)],
        ['name', 'Grey Hoodie'],
        ['category', 'TOP'],
      ]);
      expect((upload.parts[0]?.[1] as File).uri).toBe(PREPARED_URI);
    });

    it('uploads with no name or category, leaving them to be detected', async () => {
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);
      const backend = await openAddClothing();

      await press('Choose from gallery');
      await screen.findByLabelText('Selected photo');
      await press('Add garment');

      expect(
        await screen.findByLabelText('Untitled item, Removing the background…'),
      ).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
      // The seed already holds one untitled upload; this adds a second.
      expect(
        await screen.findAllByRole('button', {
          name: 'Untitled item, Uncategorised, Analysing',
        }),
      ).toHaveLength(2);
      const upload = backend.requests('POST', '/wardrobe/garments')[0]
        ?.body as {
        parts: [string, unknown][];
      };
      expect(upload.parts.map(([name]) => name)).toEqual(['image']);
    });

    it('keeps the form as it was when the picker is cancelled', async () => {
      pickerCancels();
      await openAddClothing();

      await press('Choose from gallery');

      expect(screen.queryByLabelText('Selected photo')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('explains a refused camera permission and links to Settings', async () => {
      cameraPermission(false, false);
      const openSettings = jest
        .spyOn(Linking, 'openSettings')
        .mockResolvedValue();
      await openAddClothing();

      await press('Take photo');

      expect(await screen.findByText(/needs camera access/)).toBeOnTheScreen();
      await press('Open Settings');
      expect(openSettings).toHaveBeenCalled();
    });

    it('rejects a photo that is too small, before any upload', async () => {
      pickerReturns(200, 150);
      const backend = await openAddClothing();

      await press('Choose from gallery');

      expect(
        await screen.findByText(/That photo is too small/),
      ).toBeOnTheScreen();
      expect(backend.requests('POST', '/wardrobe/garments')).toEqual([]);
    });

    it('explains the processing quota and keeps the form filled in', async () => {
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);
      const backend = await openAddClothing();
      backend.fail(
        'POST /wardrobe/garments',
        fail(429, 'JOB_QUEUE_LIMIT', 'quota'),
      );

      await press('Choose from gallery');
      await screen.findByLabelText('Selected photo');
      await fireEvent.changeText(
        screen.getByLabelText('Name (optional)'),
        'Grey Hoodie',
      );
      await press('Add garment');

      expect(
        await screen.findByText(/A few photos are still being analysed/),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Name (optional)').props.value).toBe(
        'Grey Hoodie',
      );
      expect(screen.getByLabelText('Selected photo')).toBeOnTheScreen();
    });

    /** Adds "Grey Hoodie" (a top) and returns the backend once its row is showing. */
    async function addGreyHoodie() {
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);
      const backend = await openAddClothing();
      await press('Choose from gallery');
      await screen.findByLabelText('Selected photo');
      await fireEvent.changeText(
        screen.getByLabelText('Name (optional)'),
        'Grey Hoodie',
      );
      await press('Tops');
      await press('Add garment');
      await screen.findByLabelText('Grey Hoodie, Removing the background…');
      return backend;
    }

    /** The backend moves the new garment on, and the app is told to look again. */
    async function setStatus(
      backend: Awaited<ReturnType<typeof addGreyHoodie>>,
      status: 'READY' | 'FAILED',
    ): Promise<void> {
      backend.state.garments = backend.state.garments.map(g =>
        g.name === 'Grey Hoodie' ? { ...g, status } : g,
      );
      await act(() =>
        queryClient.invalidateQueries({ queryKey: queryKeys.wardrobe.all() }),
      );
    }

    it('shows a finished upload as ready, and View opens it', async () => {
      const backend = await addGreyHoodie();

      await setStatus(backend, 'READY');

      expect(
        await screen.findByLabelText('Grey Hoodie, Your top is ready.'),
      ).toBeOnTheScreen();
      await press('View');
      expect(
        await screen.findByRole('header', { name: 'Grey Hoodie' }),
      ).toBeOnTheScreen();
    });

    it('says plainly when a photo could not be processed, and View opens it', async () => {
      const backend = await addGreyHoodie();

      await setStatus(backend, 'FAILED');

      expect(
        await screen.findByLabelText(
          'Grey Hoodie, We couldn’t process this photo. Try a clearer, well-lit one.',
        ),
      ).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'View' })).toBeOnTheScreen();
    });

    it('lists every upload from this visit, newest first', async () => {
      await addGreyHoodie();
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);
      await press('Choose from gallery');
      await screen.findByLabelText('Selected photo');
      await fireEvent.changeText(
        screen.getByLabelText('Name (optional)'),
        'Black Tee',
      );
      await press('Add garment');

      const rows = await screen.findAllByTestId('job-status');
      expect(rows.map(row => row.props.accessibilityLabel)).toEqual([
        'Black Tee, Removing the background…',
        'Grey Hoodie, Removing the background…',
      ]);
    });
  });
});
