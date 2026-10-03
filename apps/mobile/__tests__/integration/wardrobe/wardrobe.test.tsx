import { queryKeys } from '@serendeva/api-client';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import {
  mockWardrobe,
  mockWardrobeControls,
} from '../../../src/features/wardrobe/api/wardrobe.mock';
import type { Garment } from '../../../src/features/wardrobe/types';
import { renderSignedInApp } from '../../helpers/app';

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

// The wardrobe screens running in the real App (signed in), on the mock data source.
describe('wardrobe', () => {
  afterEach(() => {
    queryClient.clear();
  });

  describe('browsing', () => {
    it('shows the wardrobe with its item count and a count on every category tab', async () => {
      await renderSignedInApp();

      expect(await screen.findByText('14 items')).toBeOnTheScreen();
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
      expect(screen.getByText('Analysing photo…')).toBeOnTheScreen();
      expect(await card('Striped Polo, Tops, Failed')).toBeOnTheScreen();
    });

    it('narrows to one category from its tab', async () => {
      await renderSignedInApp();
      await card('Indigo Slim Jeans, Bottoms, favourite');

      await selectTab('Tops, 4');

      expect(await card('Black Crew Tee, Tops')).toBeOnTheScreen();
      expect(screen.getByRole('tab', { name: 'Tops, 4' })).toBeSelected();
      expect(screen.queryByText('Indigo Slim Jeans')).toBeNull();
      expect(screen.queryByText('Camel Wool Coat')).toBeNull();
    });

    it('says so when a category has nothing in it, and offers to add', async () => {
      await renderSignedInApp();

      await selectTab('Innerwear, 0');

      expect(await screen.findByText('No innerwear yet')).toBeOnTheScreen();
      await press('Add clothing');
      expect(await screen.findByText('Add to wardrobe')).toBeOnTheScreen();
    });

    it('filters to favourites, combined with the selected category', async () => {
      await renderSignedInApp();
      await card('Black Crew Tee, Tops');

      await press('♥ Favourites');

      expect(
        await card('Emerald Wrap Dress, Dresses, favourite'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Black Crew Tee')).toBeNull();

      await selectTab('Outerwear, 2');
      expect(
        await screen.findByText('No favourites here yet'),
      ).toBeOnTheScreen();
    });

    it('switches between grid and list, the list adding how often each item is worn', async () => {
      await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');
      expect(screen.getByRole('button', { name: 'Grid view' })).toBeSelected();
      expect(screen.queryByText('Worn 12 times')).toBeNull();

      await press('List view');

      expect(await screen.findByText('Worn 12 times')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'List view' })).toBeSelected();
      // A failed item shows its state where the wear count would be.
      expect(screen.getByText('Failed')).toBeOnTheScreen();
    });
  });

  describe('states', () => {
    it('shows placeholders while loading', async () => {
      mockWardrobeControls.setScenario('loading');
      await renderSignedInApp();

      expect(screen.getByLabelText('Loading your wardrobe')).toBeOnTheScreen();
      expect(screen.queryByText('Blue Oxford Shirt')).toBeNull();
    });

    it('explains a failure and recovers on retry', async () => {
      mockWardrobeControls.setScenario('error');
      await renderSignedInApp();

      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();
      expect(screen.getByText(/Can't reach Séréndeva/)).toBeOnTheScreen();

      mockWardrobeControls.setScenario('populated');
      await press('Try again');

      expect(
        await card('Blue Oxford Shirt, Tops, favourite'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Couldn’t load your wardrobe')).toBeNull();
    });

    it('invites a first item when the wardrobe is empty', async () => {
      mockWardrobeControls.setScenario('empty');
      await renderSignedInApp();

      expect(
        await screen.findByText('Your wardrobe is empty'),
      ).toBeOnTheScreen();
      expect(screen.getByText('0 items')).toBeOnTheScreen();
    });

    it('lets each state be previewed from the dev-only switcher', async () => {
      await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');

      await press('Empty');
      expect(
        await screen.findByText('Your wardrobe is empty'),
      ).toBeOnTheScreen();

      await press('Error');
      expect(
        await screen.findByText('Couldn’t load your wardrobe'),
      ).toBeOnTheScreen();

      await press('With items');
      expect(
        await card('Blue Oxford Shirt, Tops, favourite'),
      ).toBeOnTheScreen();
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

    it('toggles a favourite, and refreshes the wardrobe list behind it', async () => {
      await renderSignedInApp();
      await fireEvent.press(await card('White Linen Shirt, Tops'));
      await screen.findByRole('header', { name: 'White Linen Shirt' });

      await press('Add to favourites');

      expect(
        await screen.findByRole('button', { name: 'Remove from favourites' }),
      ).toBeSelected();
      // The wardrobe is covered by this screen, so look at what it will show on return:
      // its cached list must have been refetched with the new state.
      await waitFor(() => {
        const list = queryClient.getQueryData<Garment[]>(
          queryKeys.wardrobe.list({}),
        );
        expect(
          list?.find(garment => garment.id === 'gar_linen')?.isFavorite,
        ).toBe(true);
      });
    });

    it('explains an item that is still being analysed', async () => {
      await renderSignedInApp();
      await fireEvent.press(
        await card('Untitled item, Uncategorised, Analysing'),
      );

      expect(
        await screen.findByRole('header', { name: 'Untitled item' }),
      ).toBeOnTheScreen();
      expect(screen.getByText(/We’re analysing this photo/)).toBeOnTheScreen();
      expect(screen.getByText('Not detected yet')).toBeOnTheScreen();
      expect(screen.getByText('Never')).toBeOnTheScreen();
    });

    it('explains an item whose photo could not be processed', async () => {
      await renderSignedInApp();
      await fireEvent.press(await card('Striped Polo, Tops, Failed'));

      expect(
        await screen.findByText(/We couldn’t process this photo/),
      ).toBeOnTheScreen();
    });
  });

  describe('adding an item', () => {
    async function openAddClothing(): Promise<void> {
      await renderSignedInApp();
      await card('Blue Oxford Shirt, Tops, favourite');
      await press('Add');
      await screen.findByText('Add to wardrobe');
    }

    it('asks for a name before adding', async () => {
      await openAddClothing();

      await press('Add to wardrobe');

      expect(screen.getByText('Give the item a name.')).toBeOnTheScreen();
      // Still on the form, and nothing was added.
      expect(
        screen.getByRole('button', { name: 'Add to wardrobe' }),
      ).toBeOnTheScreen();
      expect(await mockWardrobe.list()).toHaveLength(14);
    });

    it('adds the item, returns to the wardrobe, and shows it being analysed', async () => {
      await openAddClothing();
      expect(
        screen.getByRole('button', { name: 'Detect for me' }),
      ).toBeSelected();

      await fireEvent.changeText(
        screen.getByLabelText('Name'),
        '  Grey Hoodie ',
      );
      await press('Tops');
      await press('Casual');
      await press('Add to wardrobe');

      expect(await card('Grey Hoodie, Tops, Analysing')).toBeOnTheScreen();
      expect(await screen.findByText('15 items')).toBeOnTheScreen();
      expect(screen.getByRole('tab', { name: 'Tops, 5' })).toBeOnTheScreen();
    });

    it('can leave the category to be detected', async () => {
      await openAddClothing();

      await fireEvent.changeText(screen.getByLabelText('Name'), 'Mystery item');
      await press('Add to wardrobe');

      expect(
        await card('Mystery item, Uncategorised, Analysing'),
      ).toBeOnTheScreen();
    });

    it('reports a failure and keeps what was typed', async () => {
      await openAddClothing();
      await fireEvent.changeText(screen.getByLabelText('Name'), 'Grey Hoodie');

      mockWardrobeControls.setScenario('error');
      await press('Add to wardrobe');

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Name').props.value).toBe('Grey Hoodie');
    });
  });
});
