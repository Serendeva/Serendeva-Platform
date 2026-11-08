import { fireEvent, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { SKIN_TONES } from '../../../src/design-system';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

const USER_KEY = 'serendeva.auth.user';
const [PORCELAIN, , , MEDIUM] = SKIN_TONES;

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(label), text);
}

async function openForm(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByText('Ada Lovelace');
  await fireEvent.press(
    screen.getByRole('button', { name: 'Edit profile, Ada Lovelace' }),
  );
  await screen.findByLabelText('First name');
}

const save = () => screen.getByRole('button', { name: 'Save' });
const patches = (backend: FakeBackend) =>
  backend.requests('PATCH', '/users/me');

// Editing the name and skin tone from the Profile header, in the real App, over HTTP to a fake backend.
describe('edit profile', () => {
  it('opens from the header with what the account has now', async () => {
    await renderSignedInApp({
      prepare: b => {
        b.state.account.skinTone = MEDIUM?.hex.toLowerCase() ?? null;
      },
    });
    await openForm();

    expect(screen.getByLabelText('First name')).toHaveDisplayValue('Ada');
    expect(screen.getByLabelText('Last name')).toHaveDisplayValue('Lovelace');
    // The API may hand the tone back in any case; it is still the chosen swatch.
    expect(
      await screen.findByRole('radio', {
        name: MEDIUM?.name ?? '',
        checked: true,
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(/colour-match your avatar and suggestions/),
    ).toBeOnTheScreen();
  });

  it('leaves Save on, and just goes back when nothing has changed', async () => {
    const backend = await renderSignedInApp();
    await openForm();
    expect(save()).toBeEnabled();

    await type('First name', 'Augusta');
    await type('First name', 'Ada');
    await press('Save');

    expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
    expect(screen.queryByLabelText('First name')).toBeNull();
    expect(patches(backend)).toEqual([]);
  });

  it.each([
    ['an empty first name', 'First name', '', 'Enter your first name.'],
    ['a blank last name', 'Last name', '   ', 'Enter your last name.'],
    [
      'a name over 80 characters',
      'First name',
      'x'.repeat(81),
      'Use 80 characters or fewer.',
    ],
  ])(
    'says why %s cannot be saved, without turning Save off',
    async (_name, label, text, wording) => {
      const backend = await renderSignedInApp();
      await openForm();

      await type(label, text);
      // A name is only judged once the person is done with it, or presses Save.
      expect(screen.queryByText(wording)).toBeNull();
      await press('Save');

      expect(await screen.findByText(wording)).toBeOnTheScreen();
      expect(save()).toBeEnabled();
      expect(screen.getByLabelText(label)).toBeOnTheScreen();
      expect(patches(backend)).toEqual([]);
    },
  );

  it('points out a mistake as soon as the field is left', async () => {
    await renderSignedInApp();
    await openForm();

    await type('First name', '');
    await fireEvent(screen.getByLabelText('First name'), 'blur');

    expect(await screen.findByText('Enter your first name.')).toBeOnTheScreen();
  });

  it('sends only what changed, trimmed, then shows it on Profile and keeps it for the next launch', async () => {
    const backend = await renderSignedInApp();
    await openForm();

    await type('First name', '  Augusta ');
    await press('Save');

    expect(await screen.findByText('Augusta Lovelace')).toBeOnTheScreen();
    expect(patches(backend).map(request => request.body)).toEqual([
      { firstName: 'Augusta' },
    ]);
    const stored = JSON.parse(
      (await SecureStore.getItemAsync(USER_KEY)) ?? '{}',
    ) as Record<string, unknown>;
    expect(stored).toMatchObject({
      firstName: 'Augusta',
      lastName: 'Lovelace',
    });
    // It is back on Profile, not still on the form.
    expect(screen.queryByLabelText('First name')).toBeNull();
  });

  it('sets a skin tone from the swatches', async () => {
    const backend = await renderSignedInApp();
    await openForm();
    expect(
      screen.getByRole('button', { name: 'Not set', selected: true }),
    ).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('radio', { name: PORCELAIN?.name ?? '' }),
    );
    expect(
      screen.getByRole('radio', { name: PORCELAIN?.name ?? '', checked: true }),
    ).toBeOnTheScreen();
    await press('Save');

    await screen.findByText('Ada Lovelace');
    expect(patches(backend).map(request => request.body)).toEqual([
      { skinTone: PORCELAIN?.hex },
    ]);
    expect(backend.state.account.skinTone).toBe(PORCELAIN?.hex);
  });

  it('clears a skin tone with "Not set", by sending null', async () => {
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.account.skinTone = MEDIUM?.hex ?? null;
      },
    });
    await openForm();

    await press('Not set');
    await press('Save');

    await screen.findByText('Ada Lovelace');
    expect(patches(backend).map(request => request.body)).toEqual([
      { skinTone: null },
    ]);
    expect(backend.state.account.skinTone).toBeNull();
  });

  it('shows a tone that is not one of the swatches as the current one, and lets it be replaced', async () => {
    await renderSignedInApp({
      prepare: b => {
        b.state.account.skinTone = '#123456';
      },
    });
    await openForm();

    expect(
      await screen.findByRole('radio', { name: 'Current', checked: true }),
    ).toBeOnTheScreen();
    expect(save()).toBeEnabled();
  });

  it('keeps the form, with what was typed, and says why when saving fails', async () => {
    const backend = await renderSignedInApp();
    await openForm();
    backend.fail('PATCH /users/me', 'network');
    await type('First name', 'Augusta');

    await press('Save');

    expect(
      await screen.findByText(
        "Can't reach Séréndeva. Check your connection and try again.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('First name')).toHaveDisplayValue('Augusta');
    expect(save()).toBeEnabled();
  });

  it('words a refusal from the server', async () => {
    const backend = await renderSignedInApp();
    await openForm();
    backend.fail('PATCH /users/me', fail(429, 'RATE_LIMITED'));
    await type('First name', 'Augusta');

    await press('Save');

    expect(
      await screen.findByText(
        'Too many attempts. Please wait a minute and try again.',
      ),
    ).toBeOnTheScreen();
  });

  it('says so, and offers another try, when the profile cannot be read', async () => {
    await renderSignedInApp({
      prepare: b => b.fail('GET /users/me', 'network', 2),
    });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
    await screen.findByText('Ada Lovelace');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Edit profile, Ada Lovelace' }),
    );

    expect(
      await screen.findByText('Couldn’t load your profile'),
    ).toBeOnTheScreen();
    await press('Try again');

    expect(await screen.findByLabelText('First name')).toHaveDisplayValue(
      'Ada',
    );
  });
});
