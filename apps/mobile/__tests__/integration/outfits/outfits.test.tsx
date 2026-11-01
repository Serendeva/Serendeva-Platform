import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';
import { acceptConnection, serverEmits } from '../../helpers/socket';

const DAILY = 'GET /outfits/suggestions/daily';

async function openOutfits(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Outfits' }));
}

/** The first outfit's button; there is one per outfit, so a plain query would find several. */
function firstSaveButton() {
  const [first] = screen.getAllByRole('button', { name: 'Save outfit' });
  if (!first) throw new Error('There is no Save outfit button');
  return first;
}

async function press(name: string): Promise<void> {
  await fireEvent.press(screen.getByRole('button', { name }));
}

// The Outfits tab in the real App (signed in), over HTTP to a fake backend.
describe('outfits', () => {
  describe('suggestions', () => {
    it('shows each outfit with what it is for and its fit match, and no number when there is none', async () => {
      await renderSignedInApp();
      await openOutfits();

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      // On its filter chip and on the outfit.
      expect(screen.getAllByText('Work')).toHaveLength(2);
      expect(screen.getByText('96%')).toBeOnTheScreen();
      expect(screen.getByText('Linen weekend')).toBeOnTheScreen();
      expect(screen.getAllByText('Casual outing')).toHaveLength(2);
      expect(screen.getByText('92%')).toBeOnTheScreen();
      // The third has no name and no score: a plain label, and nothing invented.
      expect(screen.getByText('Suggested look')).toBeOnTheScreen();
      expect(screen.getAllByLabelText(/fit match$/)).toHaveLength(2);
      expect(
        screen.getByText(/Navy and stone read as put together/),
      ).toBeOnTheScreen();
    });

    it('names the pieces of each outfit for a screen reader', async () => {
      await renderSignedInApp();
      await openOutfits();

      expect(
        await screen.findByLabelText('Pieces: Blue Oxford Shirt, Camel Chinos'),
      ).toBeOnTheScreen();
    });

    it('narrows to one occasion from the chips, and back to all', async () => {
      await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');

      await press('Work');
      expect(screen.getByText('Smart casual')).toBeOnTheScreen();
      expect(screen.queryByText('Linen weekend')).toBeNull();

      await press('All');
      expect(screen.getByText('Linen weekend')).toBeOnTheScreen();
    });

    it('holds the cards’ place while the suggestions load', async () => {
      const backend = await renderSignedInApp();
      const release = backend.hold(DAILY);

      await openOutfits();

      expect(await screen.findByLabelText('Loading outfits')).toBeOnTheScreen();
      release();
      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
    });
  });

  describe('while the AI is choosing', () => {
    it('says so, then shows the outfits when the server announces them', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.suggestions.mode = 'generating';
        },
      });
      await acceptConnection();
      await openOutfits();

      expect(
        await screen.findByLabelText(
          'Today’s looks, Choosing from your wardrobe. This can take a minute.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Smart casual')).toBeNull();

      backend.state.suggestions.mode = 'ready';
      await serverEmits('outfit:suggested', {
        outfitIds: ['out_smart'],
        requestType: 'daily',
      });

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
    });

    it('lets the person look again by hand', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.suggestions.mode = 'generating';
        },
      });
      await openOutfits();
      await screen.findByText('Today’s looks');

      backend.state.suggestions.mode = 'ready';
      await press('Check again');

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(
        backend.requests('GET', '/outfits/suggestions/daily'),
      ).toHaveLength(2);
    });
  });

  describe('when there is nothing to show', () => {
    it('invites adding garments when no outfit suits yet', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.suggestions.mode = 'empty';
        },
      });
      await openOutfits();

      expect(await screen.findByText('No suggestions yet')).toBeOnTheScreen();
      await press('Add garment');
      expect(
        await screen.findByText('Lay it flat on a plain surface'),
      ).toBeOnTheScreen();
    });

    it('explains a failure and recovers on retry', async () => {
      const backend = await renderSignedInApp({
        prepare: b => b.fail(DAILY, 'network'),
      });
      await openOutfits();

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(
        backend.requests('GET', '/outfits/suggestions/daily'),
      ).toHaveLength(2);
    });

    it('says plainly that today’s suggestions are used up, with no retry to spend', async () => {
      await renderSignedInApp({
        prepare: b =>
          b.fail(DAILY, fail(429, 'RATE_LIMIT_EXCEEDED', 'daily limit')),
      });
      await openOutfits();

      expect(
        await screen.findByText(/You’ve used today’s outfit suggestions/),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });
  });

  describe('saving', () => {
    it('keeps an outfit with one request and shows it saved', async () => {
      const backend = await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');

      await fireEvent.press(firstSaveButton());

      expect(
        await screen.findByRole('button', { name: 'Saved' }),
      ).toBeDisabled();
      expect(backend.requests('POST', '/outfits/out_smart/save')).toHaveLength(
        1,
      );
      expect(
        screen.getAllByRole('button', { name: 'Save outfit' }),
      ).toHaveLength(2);
    });

    it('stays unsaved and explains when saving fails', async () => {
      const backend = await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');
      backend.fail('POST /outfits/out_smart/save', 'network');

      await fireEvent.press(firstSaveButton());

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(
        screen.getAllByRole('button', { name: 'Save outfit' }),
      ).toHaveLength(3);
    });
  });
  describe('wearing', () => {
    it('records the outfit as worn once, and shows it worn today', async () => {
      const backend = await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');
      const [first] = screen.getAllByRole('button', { name: 'I wore this' });
      if (!first) throw new Error('There is no I wore this button');

      await fireEvent.press(first);

      expect(
        await screen.findByRole('button', { name: 'Worn today' }),
      ).toBeDisabled();
      expect(backend.requests('POST', '/outfits/out_smart/wear')).toHaveLength(
        1,
      );
      // The other outfits are still to be marked.
      expect(
        screen.getAllByRole('button', { name: 'I wore this' }),
      ).toHaveLength(2);
    });

    it('stays unmarked and explains when it cannot be recorded', async () => {
      const backend = await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');
      backend.fail('POST /outfits/out_smart/wear', 'network');
      const [first] = screen.getAllByRole('button', { name: 'I wore this' });
      if (!first) throw new Error('There is no I wore this button');

      await fireEvent.press(first);

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(
        screen.getAllByRole('button', { name: 'I wore this' }),
      ).toHaveLength(3);
      expect(screen.queryByRole('button', { name: 'Worn today' })).toBeNull();
    });
  });
  describe('saved outfits', () => {
    /** The seed has no kept outfit: keep the second one. */
    const keepLinen = (backend: FakeBackend): void => {
      backend.state.suggestions.outfits = backend.state.suggestions.outfits.map(
        outfit =>
          outfit.id === 'out_linen' ? { ...outfit, isSaved: true } : outfit,
      );
    };

    async function openSaved(): Promise<void> {
      await openOutfits();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Saved outfits' }),
      );
    }

    async function confirmDelete(alert: jest.SpyInstance): Promise<void> {
      const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
      await act(async () =>
        buttons.find(b => b.style === 'destructive')?.onPress?.(),
      );
    }

    it('lists the kept outfits with what can be done to them, and no Save button', async () => {
      await renderSignedInApp({ prepare: keepLinen });
      await openSaved();

      expect(await screen.findByText('Linen weekend')).toBeOnTheScreen();
      expect(screen.queryByText('Smart casual')).toBeNull();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'I wore this' }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Save outfit' })).toBeNull();
    });

    it('says plainly when nothing is kept yet', async () => {
      await renderSignedInApp();
      await openSaved();

      expect(await screen.findByText('Nothing saved yet')).toBeOnTheScreen();
    });

    it('shows an outfit kept from the suggestions when the list is opened', async () => {
      await renderSignedInApp();
      await openOutfits();
      await screen.findByText('Smart casual');
      await fireEvent.press(firstSaveButton());
      await screen.findByRole('button', { name: 'Saved' });

      await fireEvent.press(
        screen.getByRole('button', { name: 'Saved outfits' }),
      );

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(screen.queryByText('Linen weekend')).toBeNull();
    });

    it('deletes an outfit only after confirmation', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp({ prepare: keepLinen });
      await openSaved();
      await screen.findByText('Linen weekend');

      await press('Delete');
      expect(backend.requests('DELETE', '/outfits/out_linen')).toHaveLength(0);

      await confirmDelete(alert);

      expect(await screen.findByText('Nothing saved yet')).toBeOnTheScreen();
      expect(backend.requests('DELETE', '/outfits/out_linen')).toHaveLength(1);
    });

    it('keeps the outfit and explains when deleting fails', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp({ prepare: keepLinen });
      await openSaved();
      await screen.findByText('Linen weekend');
      backend.fail('DELETE /outfits/out_linen', 'network');

      await press('Delete');
      await confirmDelete(alert);

      expect(
        await screen.findByText(/Can't reach Séréndeva/),
      ).toBeOnTheScreen();
      expect(screen.getByText('Linen weekend')).toBeOnTheScreen();
    });

    it('explains a failure to load and recovers on retry', async () => {
      const backend = await renderSignedInApp({ prepare: keepLinen });
      backend.fail('GET /outfits', 'network');
      await openSaved();

      expect(
        await screen.findByText('Couldn’t load your saved outfits'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByText('Linen weekend')).toBeOnTheScreen();
    });
  });
});
