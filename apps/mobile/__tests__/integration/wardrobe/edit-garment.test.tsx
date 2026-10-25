import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { Alert, type AlertButton } from 'react-native';
import { navigationRef } from '../../../src/core/navigation/navigationRef';
import type { Garment } from '../../../src/features/wardrobe/types';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

const LINEN = '/wardrobe/garments/gar_linen';
const STYLE_NOTE = 'A style can be changed, not removed.';

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** From the wardrobe to the Edit item form of the garment with this spoken description. */
async function openEdit(description: string, title: string): Promise<void> {
  await fireEvent.press(
    await screen.findByRole('button', { name: description }),
  );
  await screen.findByRole('header', { name: title });
  await press('Edit garment');
  await screen.findByLabelText('Name');
}

const openLinen = (): Promise<void> =>
  openEdit('White Linen Shirt, Tops', 'White Linen Shirt');

const patches = (backend: FakeBackend, path = LINEN) =>
  backend.requests('PATCH', path);

const typeName = (text: string) =>
  fireEvent.changeText(screen.getByLabelText('Name'), text);

function setStatus(id: string, status: Garment['status']) {
  return (backend: FakeBackend): void => {
    backend.state.garments = backend.state.garments.map(g =>
      g.id === id ? { ...g, status } : g,
    );
  };
}

// Fixing a garment's name, category and style from its detail screen, in the real App, over HTTP
// to a fake backend that validates the update like the API does.
describe('edit a garment', () => {
  describe('where it is offered', () => {
    it('offers Edit above Delete on an item that is ready', async () => {
      await renderSignedInApp();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'White Linen Shirt, Tops' }),
      );
      await screen.findByRole('header', { name: 'White Linen Shirt' });

      const buttons = screen
        .getAllByRole('button')
        .map(b => b.props.accessibilityLabel as string);
      expect(buttons).toContain('Edit garment');
      expect(buttons.indexOf('Edit garment')).toBeLessThan(
        buttons.indexOf('Delete garment'),
      );
    });

    it.each([
      [
        'still being analysed',
        'PROCESSING',
        'Untitled item, Uncategorised, Analysing',
        'Untitled item',
      ],
      [
        'being uploaded',
        'UPLOADING',
        'Untitled item, Uncategorised, Uploading',
        'Untitled item',
      ],
      [
        'one that failed',
        'FAILED',
        'Striped Polo, Tops, Failed',
        'Striped Polo',
      ],
    ] as const)(
      'is not offered for an item %s',
      async (_label, status, description, title) => {
        await renderSignedInApp({
          prepare: setStatus(
            status === 'FAILED' ? 'gar_polo' : 'gar_processing',
            status,
          ),
        });
        await fireEvent.press(
          await screen.findByRole('button', { name: description }),
        );
        await screen.findByRole('header', { name: title });

        expect(
          screen.getByRole('button', { name: 'Delete garment' }),
        ).toBeOnTheScreen();
        expect(
          screen.queryByRole('button', { name: 'Edit garment' }),
        ).toBeNull();
      },
    );
  });

  describe('the form', () => {
    it('opens with what the item has now', async () => {
      await renderSignedInApp();
      await openLinen();

      expect(
        screen.getByRole('header', { name: 'Edit item' }),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Name')).toHaveDisplayValue(
        'White Linen Shirt',
      );
      expect(screen.getByRole('button', { name: 'Tops' })).toBeSelected();
      expect(screen.getByRole('button', { name: 'Casual' })).toBeSelected();
      expect(
        screen.getByRole('button', { name: 'Dresses' }),
      ).not.toBeSelected();
      expect(
        screen.getByText('A style can be changed, not removed.'),
      ).toBeOnTheScreen();
      // Season cannot be read back from the API, so it is not offered.
      expect(screen.queryByText(/season/i)).toBeNull();
    });

    it('explains that a style cannot be removed once one is chosen', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.garments = b.state.garments.map(g =>
            g.id === 'gar_linen' ? { ...g, style: null } : g,
          );
        },
      });
      await openLinen();
      expect(screen.queryByText(STYLE_NOTE)).toBeNull();

      await press('Sporty');
      expect(screen.getByText(STYLE_NOTE)).toBeOnTheScreen();
      // Tapping it again keeps it, and saving sends it.
      await press('Sporty');
      expect(screen.getByRole('button', { name: 'Sporty' })).toBeSelected();
      await press('Save changes');

      await screen.findByText('Sporty');
      expect(patches(backend).map(r => r.body)).toEqual([{ style: 'SPORTY' }]);
    });

    it('keeps a style once chosen: tapping it again does not clear it', async () => {
      const backend = await renderSignedInApp();
      await openLinen();

      await press('Casual');
      await press('Save changes');

      expect(patches(backend)).toEqual([]);
    });

    it('goes back without a request when nothing changed', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      await typeName('Something else');
      await typeName('White Linen Shirt');

      await press('Save changes');

      expect(
        await screen.findByRole('header', { name: 'White Linen Shirt' }),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Name')).toBeNull();
      expect(patches(backend)).toEqual([]);
    });
  });

  describe('leaving with changes not saved', () => {
    const askedToDiscard = (alert: jest.SpyInstance): AlertButton[] => {
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0]?.[0]).toBe('Discard your changes?');
      return alert.mock.calls[0]?.[2] as AlertButton[];
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('asks first, and staying keeps what was typed', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      await renderSignedInApp();
      await openLinen();
      await typeName('Cream Linen Shirt');

      await press('Back');

      const buttons = askedToDiscard(alert);
      expect(buttons.map(b => b.text)).toEqual(['Keep editing', 'Discard']);
      expect(buttons[0]?.style).toBe('cancel');
      expect(screen.getByLabelText('Name')).toHaveDisplayValue(
        'Cream Linen Shirt',
      );
    });

    it('leaves without saving once the person chooses Discard', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await openLinen();
      await press('Outerwear');
      await press('Back');

      const discard = askedToDiscard(alert).find(b => b.text === 'Discard');
      await act(async () => discard?.onPress?.());

      expect(
        await screen.findByRole('header', { name: 'White Linen Shirt' }),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Name')).toBeNull();
      expect(patches(backend)).toEqual([]);
    });

    it('does not ask when nothing differs from what is saved', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      await renderSignedInApp();
      await openLinen();
      await typeName('Something else');
      await typeName('White Linen Shirt');

      await press('Back');

      expect(
        await screen.findByRole('header', { name: 'White Linen Shirt' }),
      ).toBeOnTheScreen();
      expect(alert).not.toHaveBeenCalled();
    });

    it('does not ask after saving, nor when the item turned out to be gone', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp();
      await openLinen();
      await typeName('Cream Linen Shirt');
      await press('Save changes');
      await screen.findByRole('header', { name: 'Cream Linen Shirt' });
      expect(alert).not.toHaveBeenCalled();

      await press('Edit garment');
      await screen.findByLabelText('Name');
      backend.state.garments = backend.state.garments.filter(
        g => g.id !== 'gar_linen',
      );
      await typeName('Another name');
      // Back while the re-read that confirms the item is gone is still on its way.
      const release = backend.hold(`GET ${LINEN}`);
      await press('Save changes');
      await screen.findByText('This item is gone');
      await press('Back');
      release();

      expect(alert).not.toHaveBeenCalled();
    });
  });

  describe('saving', () => {
    it('sends only the name when only the name changed, and the detail shows it', async () => {
      const backend = await renderSignedInApp();
      await openLinen();

      await typeName('  Cream Linen Shirt ');
      await press('Save changes');

      expect(
        await screen.findByRole('header', { name: 'Cream Linen Shirt' }),
      ).toBeOnTheScreen();
      expect(patches(backend).map(r => r.body)).toEqual([
        { name: 'Cream Linen Shirt' },
      ]);
    });

    it('sends the category and style together when both changed', async () => {
      const backend = await renderSignedInApp();
      await openLinen();

      await press('Outerwear');
      await press('Formal');
      await press('Save changes');

      await screen.findByText('Formal');
      expect(patches(backend).map(r => r.body)).toEqual([
        { category: 'OUTERWEAR', style: 'FORMAL' },
      ]);
    });

    it('refreshes the wardrobe behind it, counts included', async () => {
      await renderSignedInApp();
      await openLinen();

      await press('Outerwear');
      await press('Save changes');
      await screen.findByRole('header', { name: 'White Linen Shirt' });
      await press('Back');

      expect(
        await screen.findByRole('tab', { name: 'Tops, 3' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('tab', { name: 'Outerwear, 3' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'White Linen Shirt, Outerwear' }),
      ).toBeOnTheScreen();
    });

    it('names an item that has no name, and may leave it unnamed while changing something else', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.garments = b.state.garments.map(g =>
            g.id === 'gar_linen' ? { ...g, name: null } : g,
          );
        },
      });
      await openEdit('Untitled item, Tops', 'Untitled item');
      expect(screen.getByLabelText('Name')).toHaveDisplayValue('');

      await press('Dresses');
      await press('Save changes');

      await screen.findByRole('header', { name: 'Untitled item' });
      expect(patches(backend).map(r => r.body)).toEqual([
        { category: 'DRESS' },
      ]);
    });

    it('sends one request when Save is tapped twice before the screen has redrawn', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      const release = backend.hold(`PATCH ${LINEN}`);
      await typeName('Cream Linen Shirt');
      const save = screen.getByRole('button', { name: 'Save changes' });

      await act(async () => {
        void fireEvent.press(save);
        void fireEvent.press(save);
      });
      release();

      await screen.findByRole('header', { name: 'Cream Linen Shirt' });
      expect(patches(backend)).toHaveLength(1);
    });
  });

  describe('what cannot be saved', () => {
    it('says a saved name cannot be removed, and sends nothing', async () => {
      const backend = await renderSignedInApp();
      await openLinen();

      await typeName('   ');
      await press('Save changes');

      expect(
        await screen.findByText('A name can’t be removed, only changed.'),
      ).toBeOnTheScreen();
      expect(patches(backend)).toEqual([]);
      // Fixing it removes the message.
      await typeName('Cream Linen Shirt');
      expect(
        screen.queryByText('A name can’t be removed, only changed.'),
      ).toBeNull();
    });

    it('says when a name is too long, and sends nothing', async () => {
      const backend = await renderSignedInApp();
      await openLinen();

      await typeName('x'.repeat(121));
      await press('Save changes');

      expect(
        await screen.findByText('Keep the name under 120 characters.'),
      ).toBeOnTheScreen();
      expect(patches(backend)).toEqual([]);
    });
  });

  describe('when saving fails', () => {
    it('keeps the form and says the network is down, then saves on retry', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      backend.fail(`PATCH ${LINEN}`, 'network');

      await typeName('Cream Linen Shirt');
      await press('Save changes');

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Name')).toHaveDisplayValue(
        'Cream Linen Shirt',
      );

      await press('Save changes');
      expect(
        await screen.findByRole('header', { name: 'Cream Linen Shirt' }),
      ).toBeOnTheScreen();
      expect(patches(backend)).toHaveLength(2);
    });

    it('keeps the form and asks for a check when the API refuses the details', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      backend.fail(
        `PATCH ${LINEN}`,
        fail(400, 'VALIDATION_ERROR', 'name must be shorter'),
      );

      await typeName('Cream Linen Shirt');
      await press('Save changes');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/Some details look invalid/);
      // The server's own wording is not shown.
      expect(screen.queryByText(/must be shorter/)).toBeNull();
      expect(screen.getByLabelText('Name')).toHaveDisplayValue(
        'Cream Linen Shirt',
      );
    });

    it('says the item is gone when it was removed meanwhile, and leads back to the wardrobe', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      backend.state.garments = backend.state.garments.filter(
        g => g.id !== 'gar_linen',
      );

      await typeName('Cream Linen Shirt');
      await press('Save changes');

      expect(await screen.findByText('This item is gone')).toBeOnTheScreen();
      expect(
        screen.getByText('This item is no longer in your wardrobe.'),
      ).toBeOnTheScreen();
      await press('Back to wardrobe');

      expect(await screen.findByText('13 pieces')).toBeOnTheScreen();
      expect(screen.queryByText('White Linen Shirt')).toBeNull();
    });
  });

  describe('an item removed while it is being edited', () => {
    async function saveAfterRemoval(): Promise<FakeBackend> {
      const backend = await renderSignedInApp();
      await openLinen();
      backend.state.garments = backend.state.garments.filter(
        g => g.id !== 'gar_linen',
      );
      await typeName('Cream Linen Shirt');
      await press('Save changes');
      await screen.findByText('This item is gone');
      return backend;
    }

    it('says so on the form’s own page, never swapping it for the loading state', async () => {
      const backend = await renderSignedInApp();
      await openLinen();
      backend.state.garments = backend.state.garments.filter(
        g => g.id !== 'gar_linen',
      );
      const loads = (): number => backend.requests('GET', LINEN).length;
      const before = loads();
      // The loading state is the only thing that labels itself "Loading item".
      const seen: boolean[] = [];
      const unsubscribe = queryClient.getQueryCache().subscribe(() => {
        seen.push(screen.queryByLabelText('Loading item') !== null);
      });

      await typeName('Cream Linen Shirt');
      await press('Save changes');
      await screen.findByText('This item is gone');
      await waitFor(() => expect(queryClient.isFetching()).toBe(0));
      unsubscribe();

      expect(seen).not.toContain(true);
      // One re-read to learn the item is gone, not a rebuilt query loading from scratch.
      expect(loads()).toBe(before + 1);
      expect(screen.queryByLabelText('Loading item')).toBeNull();
    });

    it('does not show the removed item again on the detail screen behind', async () => {
      await saveAfterRemoval();

      await press('Back');

      expect(await screen.findByText('This item is gone')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Edit garment' })).toBeNull();
    });
  });

  describe('opened without the item at hand', () => {
    const openDirectly = async (): Promise<void> => {
      await act(async () =>
        navigationRef.navigate('EditGarment', { garmentId: 'gar_blazer' }),
      );
    };

    it('holds the form’s place while the item loads', async () => {
      const backend = await renderSignedInApp();
      const release = backend.hold('GET /wardrobe/garments/gar_blazer');

      await openDirectly();

      expect(await screen.findByLabelText('Loading item')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
      release();
      expect(await screen.findByLabelText('Name')).toHaveDisplayValue(
        'Navy Blazer',
      );
    });

    it('explains a failed load and tries again', async () => {
      const backend = await renderSignedInApp();
      backend.fail('GET /wardrobe/garments/gar_blazer', 'network');

      await openDirectly();

      expect(
        await screen.findByText('Couldn’t load this item'),
      ).toBeOnTheScreen();
      await press('Try again');
      expect(await screen.findByLabelText('Name')).toHaveDisplayValue(
        'Navy Blazer',
      );
    });

    it('says an item that is not there any more is gone', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.garments = b.state.garments.filter(
            g => g.id !== 'gar_blazer',
          );
        },
      });

      await openDirectly();

      expect(await screen.findByText('This item is gone')).toBeOnTheScreen();
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Back to wardrobe' }),
        ).toBeOnTheScreen(),
      );
    });
  });
});
