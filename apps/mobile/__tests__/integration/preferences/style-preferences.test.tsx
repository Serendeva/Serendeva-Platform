import { fireEvent, screen } from '@testing-library/react-native';
import { SWATCH_COLOURS } from '../../../src/design-system';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

const PREFERENCES = '/users/me/preferences';
const DAILY = '/outfits/suggestions/daily';
const [BLACK, , , , , RED] = SWATCH_COLOURS;

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function openProfile(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByText('Ada Lovelace');
}

async function openScreen(): Promise<void> {
  await openProfile();
  await fireEvent.press(
    await screen.findByRole('button', { name: /^Style preferences/ }),
  );
  await screen.findByText('Styles you like');
}

const save = () => screen.getByRole('button', { name: 'Save' });
const puts = (backend: FakeBackend) => backend.requests('PUT', PREFERENCES);
const chip = (name: string, selected: boolean) =>
  screen.getByRole('button', { name, selected });
const swatch = (name: string, checked: boolean) =>
  screen.getByRole('checkbox', { name, checked });

// Style preferences from the Profile tab, in the real App, over HTTP to a fake backend.
describe('style preferences', () => {
  describe('the Profile row', () => {
    it('says "Not set" until something is chosen', async () => {
      await renderSignedInApp();
      await openProfile();

      expect(
        await screen.findByRole('button', {
          name: 'Style preferences, Not set',
        }),
      ).toBeOnTheScreen();
    });

    it('sums up what is saved', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: ['CASUAL', 'SMART_CASUAL', 'SPORTY'],
            dislikedColors: [],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openProfile();

      expect(
        await screen.findByRole('button', {
          name: 'Style preferences, Casual, Smart casual +1',
        }),
      ).toBeOnTheScreen();
    });

    it('shows no value, but still opens, when the preferences cannot be read', async () => {
      await renderSignedInApp({
        prepare: b => b.fail(`GET ${PREFERENCES}`, 'network', 2),
      });
      await openProfile();

      expect(
        await screen.findByRole('button', { name: 'Style preferences' }),
      ).toBeOnTheScreen();
    });
  });

  describe('the form', () => {
    it('opens with what is saved already chosen', async () => {
      await renderSignedInApp({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: ['FORMAL'],
            dislikedColors: [RED?.hex ?? ''],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openScreen();

      expect(chip('Formal', true)).toBeOnTheScreen();
      expect(chip('Casual', false)).toBeOnTheScreen();
      expect(swatch('Red', true)).toBeOnTheScreen();
      expect(swatch('Blue', false)).toBeOnTheScreen();
      // Every style, and every colour, can be picked.
      expect(screen.getAllByRole('checkbox')).toHaveLength(
        SWATCH_COLOURS.length,
      );
    });

    it('marks a chosen colour with a tick, not only a ring', async () => {
      await renderSignedInApp();
      await openScreen();
      expect(screen.queryByTestId('swatch-tick-Red')).toBeNull();

      await fireEvent.press(swatch('Red', false));

      expect(screen.getByTestId('swatch-tick-Red')).toBeOnTheScreen();
      expect(swatch('Red', true)).toBeOnTheScreen();
    });

    it('keeps a saved colour that is not in the palette, so saving does not lose it', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: [],
            dislikedColors: ['#123456'],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openScreen();

      expect(swatch('Other colour #123456', true)).toBeOnTheScreen();
      await fireEvent.press(swatch('Red', false));
      await press('Save');

      await screen.findByText('Ada Lovelace');
      expect(puts(backend).map(request => request.body)).toEqual([
        { dislikedColors: ['#123456', RED?.hex] },
      ]);
    });

    it('leaves Save on, and just goes back when nothing has changed', async () => {
      const backend = await renderSignedInApp();
      await openScreen();
      expect(save()).toBeEnabled();

      await fireEvent.press(chip('Casual', false));
      await fireEvent.press(chip('Casual', true));
      await press('Save');

      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      expect(screen.queryByText('Styles you like')).toBeNull();
      expect(puts(backend)).toEqual([]);
    });

    it('sends only the list that changed, styles in the order they were chosen', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: [],
            dislikedColors: [BLACK?.hex ?? ''],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openScreen();

      await fireEvent.press(chip('Sporty', false));
      await fireEvent.press(chip('Casual', false));
      await press('Save');

      expect(
        await screen.findByRole('button', {
          name: 'Style preferences, Sporty, Casual',
        }),
      ).toBeOnTheScreen();
      expect(puts(backend).map(request => request.body)).toEqual([
        { preferredStyles: ['SPORTY', 'CASUAL'] },
      ]);
      expect(backend.state.preferences.dislikedColors).toEqual([BLACK?.hex]);
    });

    it('clears a list by sending it empty', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: ['CASUAL'],
            dislikedColors: [RED?.hex ?? ''],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openScreen();

      await fireEvent.press(chip('Casual', true));
      await press('Save');

      expect(
        await screen.findByRole('button', {
          name: 'Style preferences, 1 colour to avoid',
        }),
      ).toBeOnTheScreen();
      expect(puts(backend).map(request => request.body)).toEqual([
        { preferredStyles: [] },
      ]);
      expect(backend.state.preferences.preferredStyles).toEqual([]);
    });

    it('stops at twelve colours and says why', async () => {
      const backend = await renderSignedInApp({
        prepare: b => {
          // Eleven of ours and one set elsewhere: twelve, the most the list holds.
          b.state.preferences = {
            preferredStyles: [],
            dislikedColors: [
              '#123456',
              ...SWATCH_COLOURS.slice(1).map(colour => colour.hex),
            ],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await openScreen();

      await fireEvent.press(swatch('Black', false));

      expect(
        await screen.findByText('You can avoid up to 12 colours.'),
      ).toBeOnTheScreen();
      expect(swatch('Black', false)).toBeOnTheScreen();
      // One can still be put back.
      await fireEvent.press(swatch('Other colour #123456', true));
      await fireEvent.press(swatch('Black', false));
      await press('Save');
      await screen.findByText('Ada Lovelace');
      expect(puts(backend)).toHaveLength(1);
      expect(
        (puts(backend)[0]?.body as { dislikedColors: string[] }).dislikedColors,
      ).toHaveLength(12);
    });
  });

  describe('when it goes wrong', () => {
    it('says so, keeps the choices, and saves on the next try', async () => {
      const backend = await renderSignedInApp();
      await openScreen();
      backend.fail(`PUT ${PREFERENCES}`, 'network');
      await fireEvent.press(chip('Formal', false));

      await press('Save');

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(chip('Formal', true)).toBeOnTheScreen();
      expect(save()).toBeEnabled();

      await press('Save');
      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      expect(backend.state.preferences.preferredStyles).toEqual(['FORMAL']);
    });

    it('words a refusal from the server', async () => {
      const backend = await renderSignedInApp();
      await openScreen();
      backend.fail(`PUT ${PREFERENCES}`, fail(400, 'VALIDATION_ERROR'));
      await fireEvent.press(chip('Formal', false));

      await press('Save');

      expect(
        await screen.findByText(
          'Some details look invalid. Please check them and try again.',
        ),
      ).toBeOnTheScreen();
    });

    it('says so, and offers another try, when the preferences cannot be read', async () => {
      await renderSignedInApp({
        prepare: b => b.fail(`GET ${PREFERENCES}`, 'network', 2),
      });
      await openProfile();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Style preferences' }),
      );

      expect(
        await screen.findByText('Couldn’t load your preferences'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByText('Styles you like')).toBeOnTheScreen();
    });

    it('holds a place for the form while the preferences load', async () => {
      let release: () => void = () => undefined;
      await renderSignedInApp({
        prepare: b => {
          release = b.hold(`GET ${PREFERENCES}`);
        },
      });
      await openProfile();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Style preferences' }),
      );

      expect(
        await screen.findByLabelText('Loading your preferences'),
      ).toBeOnTheScreen();
      release();
      expect(await screen.findByText('Styles you like')).toBeOnTheScreen();
    });
  });

  describe('today’s suggestions', () => {
    it('are asked for again after a change, and the Outfits tab copes with the new run', async () => {
      const backend = await renderSignedInApp();
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      const before = backend.requests('GET', DAILY).length;

      await openScreen();
      await fireEvent.press(chip('Formal', false));
      await press('Save');
      await screen.findByText('Ada Lovelace');

      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      expect(
        await screen.findByLabelText(
          'Today’s looks, Choosing from your wardrobe. This can take a minute.',
        ),
      ).toBeOnTheScreen();
      expect(backend.requests('GET', DAILY).length).toBeGreaterThan(before);

      // The run finishes: "Check again" shows what it made.
      backend.state.suggestions.mode = 'ready';
      await press('Check again');
      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
    });

    it('are left alone when nothing changed', async () => {
      const backend = await renderSignedInApp();
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      await screen.findByText('Smart casual');
      const before = backend.requests('GET', DAILY).length;

      await openScreen();
      await press('Save');
      await screen.findByText('Ada Lovelace');
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(backend.requests('GET', DAILY)).toHaveLength(before);
    });

    it('are not asked for again when the save fails', async () => {
      const backend = await renderSignedInApp();
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      await screen.findByText('Smart casual');
      const before = backend.requests('GET', DAILY).length;

      await openScreen();
      backend.fail(`PUT ${PREFERENCES}`, fail(500, 'INTERNAL'));
      await fireEvent.press(chip('Formal', false));
      await press('Save');
      await screen.findByText(/having trouble/);

      expect(backend.requests('GET', DAILY)).toHaveLength(before);
    });
  });
});
