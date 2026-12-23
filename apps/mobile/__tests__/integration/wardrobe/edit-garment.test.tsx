import { queryKeys } from '@serendeva/api-client';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { Alert, type AlertButton } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import { seedGarments, type FakeBackend } from '../../helpers/backend';
import { navigationRef } from '../../../src/core/navigation/navigationRef';
import { fail } from '../../helpers/http';

const ITEM = '/wardrobe/garments/gar_oxford';
async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}
async function openItem(): Promise<void> {
  await press('Blue Oxford Shirt, Tops, favourite');
  await screen.findByRole('header', { name: 'Blue Oxford Shirt' });
}
async function openEditor(): Promise<void> {
  await openItem();
  await press('Edit item');
  await screen.findByLabelText('Item name');
}
async function typeName(value: string): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('Item name'), value);
}
const patches = (backend: FakeBackend) => backend.requests('PATCH', ITEM);

/** The buttons of the last native alert, in order. */
function alertButtons(alert: jest.SpyInstance): AlertButton[] {
  return (alert.mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
}
async function choose(alert: jest.SpyInstance, text: string): Promise<void> {
  const button = alertButtons(alert).find(b => b.text === text);
  if (!button) throw new Error(`the alert has no "${text}" button`);
  await act(async () => button.onPress?.());
}

describe('editing an item', () => {
  it('starts with the saved fields and disables saving without changes', async () => {
    await renderSignedInApp();
    await openEditor();
    expect(screen.getByDisplayValue('Blue Oxford Shirt')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Tops' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Smart casual' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('sends only a trimmed name and shows the correction on detail and the grid', async () => {
    const backend = await renderSignedInApp();
    await openEditor();
    await typeName('  Work shirt  ');
    await press('Save changes');
    await screen.findByRole('header', { name: 'Work shirt' });
    expect(patches(backend).map(row => row.body)).toEqual([
      { name: 'Work shirt' },
    ]);
    await press('Back');
    await screen.findByRole('button', { name: 'Work shirt, Tops, favourite' });
  });

  it('corrects category and style without changing the name or favourite flag', async () => {
    const backend = await renderSignedInApp();
    await openEditor();
    await press('Outerwear');
    await press('Formal');
    await press('Save changes');
    await screen.findByRole('header', { name: 'Blue Oxford Shirt' });
    expect(patches(backend).map(row => row.body)).toEqual([
      { category: 'OUTERWEAR', style: 'FORMAL' },
    ]);
    await press('Back');
    await screen.findByRole('tab', { name: 'Outerwear, 3' });
    await screen.findByRole('button', {
      name: 'Blue Oxford Shirt, Outerwear, favourite',
    });
  });

  it('allows a name-only correction without filling undetected fields', async () => {
    const garments = seedGarments().map(g =>
      g.id === 'gar_oxford' ? { ...g, category: null, style: null } : g,
    );
    const backend = await renderSignedInApp({ garments });
    await press('Blue Oxford Shirt, Uncategorised, favourite');
    await press('Edit item');
    await screen.findByLabelText('Item name');
    await typeName('My shirt');
    await press('Save changes');
    await screen.findByRole('header', { name: 'My shirt' });
    expect(patches(backend).map(row => row.body)).toEqual([
      { name: 'My shirt' },
    ]);
  });

  it.each(['', '   ', 'x'.repeat(121)])(
    'rejects an invalid changed name (%s)',
    async name => {
      const backend = await renderSignedInApp();
      await openEditor();
      await typeName(name);
      await press('Save changes');
      await screen.findByText(
        name.trim()
          ? 'Use 120 characters or fewer.'
          : 'Enter a name. An existing name cannot be cleared.',
      );
      expect(patches(backend)).toHaveLength(0);
    },
  );

  it('leaves an unnamed item unnamed when correcting only its category', async () => {
    const backend = await renderSignedInApp({
      garments: seedGarments().map(g =>
        g.id === 'gar_oxford' ? { ...g, name: null } : g,
      ),
    });
    await press('Untitled item, Tops, favourite');
    await press('Edit item');
    await screen.findByLabelText('Item name');
    await press('Dresses');
    await press('Save changes');
    await screen.findByRole('header', { name: 'Untitled item' });
    expect(patches(backend).map(row => row.body)).toEqual([
      { category: 'DRESS' },
    ]);
  });

  describe('leaving with edits not saved', () => {
    let alert: jest.SpyInstance;
    beforeEach(() => {
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });
    afterEach(() => {
      alert.mockRestore();
    });

    it('asks first, and Keep editing stays on the form with the draft', async () => {
      const backend = await renderSignedInApp();
      await openEditor();
      await typeName('Not saved');

      await press('Back');

      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0]?.[0]).toBe('Discard your changes?');
      expect(alertButtons(alert).map(b => [b.text, b.style])).toEqual([
        ['Keep editing', 'cancel'],
        ['Discard', 'destructive'],
      ]);
      await choose(alert, 'Keep editing');
      expect(screen.getByDisplayValue('Not saved')).toBeOnTheScreen();
      expect(
        screen.queryByRole('header', { name: 'Blue Oxford Shirt' }),
      ).toBeNull();
      expect(patches(backend)).toHaveLength(0);
    });

    it('cancels without saving when Discard is chosen', async () => {
      const backend = await renderSignedInApp();
      await openEditor();
      await press('Formal');

      await press('Back');
      await choose(alert, 'Discard');

      await screen.findByRole('header', { name: 'Blue Oxford Shirt' });
      expect(patches(backend)).toHaveLength(0);
    });

    it('does not ask when nothing differs from the saved item', async () => {
      await renderSignedInApp();
      await openEditor();
      await typeName('Changed');
      await typeName('Blue Oxford Shirt ');

      await press('Back');

      await screen.findByRole('header', { name: 'Blue Oxford Shirt' });
      expect(alert).not.toHaveBeenCalled();
    });

    it('does not ask after a save', async () => {
      await renderSignedInApp();
      await openEditor();
      await typeName('Work shirt');

      await press('Save changes');

      await screen.findByRole('header', { name: 'Work shirt' });
      expect(alert).not.toHaveBeenCalled();
    });

    it('does not ask once a save finds the item gone', async () => {
      await renderSignedInApp({
        prepare: b => b.fail(`PATCH ${ITEM}`, fail(404, 'GARMENT_NOT_FOUND')),
      });
      await openEditor();
      await typeName('Work shirt');
      await press('Save changes');
      await screen.findByText('This item is no longer in your wardrobe.');

      await press('Back');

      await waitFor(() =>
        expect(screen.queryByLabelText('Item name')).toBeNull(),
      );
      expect(alert).not.toHaveBeenCalled();
    });

    it('asks again when a failed save leaves the edits unsaved', async () => {
      await renderSignedInApp({
        prepare: b => b.fail(`PATCH ${ITEM}`, 'network'),
      });
      await openEditor();
      await typeName('Work shirt');
      await press('Save changes');
      await screen.findByText(/Can't reach Séréndeva/);

      await press('Back');

      expect(alert).toHaveBeenCalledTimes(1);
      await choose(alert, 'Keep editing');
      expect(screen.getByDisplayValue('Work shirt')).toBeOnTheScreen();
    });
  });

  it('keeps the draft on a failed save and succeeds on retry', async () => {
    const backend = await renderSignedInApp({
      prepare: b => b.fail(`PATCH ${ITEM}`, 'network'),
    });
    await openEditor();
    await typeName('Work shirt');
    await press('Save changes');
    await screen.findByText(/Can't reach Séréndeva/);
    expect(screen.getByDisplayValue('Work shirt')).toBeOnTheScreen();
    await press('Save changes');
    await screen.findByRole('header', { name: 'Work shirt' });
    expect(patches(backend)).toHaveLength(2);
  });

  it('disables the form while saving and prevents a duplicate save', async () => {
    const backend = await renderSignedInApp();
    await openEditor();
    await typeName('Work shirt');
    const release = backend.hold(`PATCH ${ITEM}`);
    await press('Save changes');
    await press('Save changes');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Formal' })).toBeDisabled();
    expect(screen.getByLabelText('Item name')).toHaveProp('editable', false);
    expect(patches(backend)).toHaveLength(1);
    await act(async () => release());
    await screen.findByRole('header', { name: 'Work shirt' });
  });

  it.each(['PROCESSING', 'FAILED'] as const)(
    'blocks editing a %s garment',
    async status => {
      const backend = await renderSignedInApp({
        garments: seedGarments().map(g =>
          g.id === 'gar_oxford' ? { ...g, status } : g,
        ),
      });
      await press(
        `Blue Oxford Shirt, Tops, ${status === 'FAILED' ? 'Failed' : 'Analysing'}, favourite`,
      );
      await screen.findByRole('header', { name: 'Blue Oxford Shirt' });
      expect(screen.getByRole('button', { name: 'Edit item' })).toBeDisabled();
      await act(async () =>
        navigationRef.navigate('EditGarment', { garmentId: 'gar_oxford' }),
      );
      await screen.findByText('This item isn’t ready to edit');
      expect(screen.queryByLabelText('Item name')).toBeNull();
      expect(patches(backend)).toHaveLength(0);
    },
  );

  it('handles an item deleted while the form is open without losing the draft', async () => {
    await renderSignedInApp({
      prepare: b => b.fail(`PATCH ${ITEM}`, fail(404, 'GARMENT_NOT_FOUND')),
    });
    await openEditor();
    await typeName('Work shirt');
    await press('Save changes');
    await screen.findByText('This item is no longer in your wardrobe.');
    expect(screen.getByDisplayValue('Work shirt')).toBeOnTheScreen();
  });

  it('announces loading and recovers from an initial load failure', async () => {
    const backend = await renderSignedInApp({
      prepare: b => b.fail(`GET ${ITEM}`, 'network'),
    });
    const release = backend.hold(`GET ${ITEM}`);
    await act(async () =>
      navigationRef.navigate('EditGarment', { garmentId: 'gar_oxford' }),
    );
    await screen.findByLabelText('Loading item to edit');
    await act(async () => release());
    await screen.findByText(/Can't reach Séréndeva/);
    await press('Try again');
    await screen.findByDisplayValue('Blue Oxford Shirt');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Save changes' }),
      ).toBeDisabled(),
    );
  });
  it('preserves a draft and an unedited remote name across a background refresh', async () => {
    const backend = await renderSignedInApp();
    await openEditor();
    await press('Formal');
    backend.state.garments = backend.state.garments.map(g =>
      g.id === 'gar_oxford' ? { ...g, name: 'Remote name' } : g,
    );
    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.wardrobe.detail('gar_oxford'),
      });
    });
    expect(screen.getByRole('button', { name: 'Formal' })).toBeSelected();
    await press('Save changes');
    await screen.findByRole('header', { name: 'Remote name' });
    expect(patches(backend).map(row => row.body)).toEqual([
      { style: 'FORMAL' },
    ]);
  });
  it('does not rename an untouched item whose stored name contains spaces', async () => {
    const backend = await renderSignedInApp({
      garments: seedGarments().map(g =>
        g.id === 'gar_oxford' ? { ...g, name: ' Blue Oxford Shirt ' } : g,
      ),
    });
    await act(async () =>
      navigationRef.navigate('EditGarment', { garmentId: 'gar_oxford' }),
    );
    await screen.findByLabelText('Item name');
    await press('Formal');
    await press('Save changes');
    await waitFor(() => expect(patches(backend)).toHaveLength(1));
    expect(patches(backend).map(row => row.body)).toEqual([
      { style: 'FORMAL' },
    ]);
  });
});
