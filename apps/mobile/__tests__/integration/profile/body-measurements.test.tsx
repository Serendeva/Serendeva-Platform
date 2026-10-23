import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import { savedMetrics, type FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(label), text);
}

/** Types a value and leaves the field, which is when its mistakes are pointed out. */
async function typeAndLeave(label: string, text: string): Promise<void> {
  await type(label, text);
  await fireEvent(screen.getByLabelText(label), 'blur');
}

async function openMeasurements(
  options: { consent?: boolean; saved?: boolean } = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({
    prepare: b => {
      b.state.bodyDataConsent = options.consent ?? true;
      if (options.saved) b.state.bodyMetrics = savedMetrics();
    },
  });
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await screen.findByText('Ada Lovelace');
  await press('Body measurements');
  return backend;
}

const save = () => screen.getByRole('button', { name: 'Save' });
const puts = (backend: FakeBackend) =>
  backend
    .requests('PUT', '/users/me/body-metrics')
    .map(request => request.body);

// Typing in and managing body measurements from Profile, in the real App, over HTTP to a fake backend.
describe('body measurements', () => {
  describe('getting there', () => {
    it('opens an empty form, not an error, when nothing is saved yet', async () => {
      const backend = await openMeasurements();

      expect(await screen.findByLabelText('Height (cm)')).toHaveDisplayValue(
        '',
      );
      expect(backend.requests('GET', '/users/me/body-metrics')).toHaveLength(1);
      expect(screen.getByLabelText('Weight (kg)')).toBeOnTheScreen();
      expect(screen.getByLabelText('Chest (cm)')).toBeOnTheScreen();
      expect(screen.getByLabelText('Waist (cm)')).toBeOnTheScreen();
      expect(screen.getByLabelText('Hips (cm)')).toBeOnTheScreen();
      expect(screen.queryByText(/couldn.t/i)).toBeNull();
      expect(save()).toBeEnabled();
    });

    it('says they stay private', async () => {
      await openMeasurements();

      expect(
        await screen.findByText(/stay private.*never shared with stores/i),
      ).toBeOnTheScreen();
    });

    it('asks for consent first, then lands back on the measurements', async () => {
      const backend = await openMeasurements({ consent: false });

      expect(
        await screen.findByRole('header', {
          name: 'Before we build your avatar',
        }),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Height (cm)')).toBeNull();
      await press('Allow and continue');

      expect(await screen.findByLabelText('Height (cm)')).toBeOnTheScreen();
      expect(
        backend.requests('PUT', '/users/me/consents/body-data')[0]?.body,
      ).toEqual({ granted: true });
    });

    it('goes back to Profile, sending nothing, on "Not now"', async () => {
      const backend = await openMeasurements({ consent: false });
      await screen.findByRole('header', {
        name: 'Before we build your avatar',
      });

      await press('Not now');

      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      expect(screen.queryByLabelText('Height (cm)')).toBeNull();
      expect(backend.requests('PUT')).toEqual([]);
    });

    it('offers another try when it cannot tell whether body data is allowed', async () => {
      await renderSignedInApp({
        prepare: b => b.fail('GET /users/me', 'network', 2),
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await press('Body measurements');

      expect(
        await screen.findByText('Couldn’t load your measurements'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByLabelText('Height (cm)')).toBeOnTheScreen();
    });
  });

  describe('what is saved', () => {
    it('fills the form with it, and opens the extra measurements when one is saved there', async () => {
      await openMeasurements({ saved: true });

      expect(await screen.findByLabelText('Height (cm)')).toHaveDisplayValue(
        '172',
      );
      expect(screen.getByLabelText('Weight (kg)')).toHaveDisplayValue('64.5');
      expect(screen.getByLabelText('Inseam (cm)')).toHaveDisplayValue('78');
      expect(screen.getByLabelText('Chest (cm)')).toHaveDisplayValue('');
    });

    it('keeps the extra measurements folded away until asked, when none is saved there', async () => {
      await openMeasurements();
      await screen.findByLabelText('Height (cm)');
      expect(screen.queryByLabelText('Shoulder width (cm)')).toBeNull();

      await press('More measurements');

      expect(screen.getByLabelText('Shoulder width (cm)')).toBeOnTheScreen();
      expect(screen.getByLabelText('Arm length (cm)')).toBeOnTheScreen();
      expect(
        screen.getByLabelText('Neck circumference (cm)'),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Foot length (cm)')).toBeOnTheScreen();
      expect(screen.getByLabelText('Foot width (cm)')).toBeOnTheScreen();
    });

    it('says so, and offers another try, when they cannot be read', async () => {
      await renderSignedInApp({
        prepare: b => b.fail('GET /users/me/body-metrics', 'network'),
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Profile' }),
      );
      await press('Body measurements');

      expect(
        await screen.findByText('Couldn’t load your measurements'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByLabelText('Height (cm)')).toBeOnTheScreen();
    });
  });

  describe('typing numbers in', () => {
    it('saves a first measurement, accepting a comma as the decimal mark', async () => {
      const backend = await openMeasurements();
      await type('Height (cm)', ' 172,5 ');

      await press('Save');

      expect(await screen.findByText('Saved.')).toBeOnTheScreen();
      expect(puts(backend)).toEqual([{ height: 172.5 }]);
      expect(backend.state.bodyMetrics).toMatchObject({
        height: 172.5,
        source: 'manual',
      });
      // Nothing left to save until something changes again: pressing Save says so.
      await press('Save');
      expect(await screen.findByText('Nothing new to save.')).toBeOnTheScreen();
      expect(puts(backend)).toHaveLength(1);
    });

    it('sends only what changed, and null for what was emptied', async () => {
      const backend = await openMeasurements({ saved: true });
      await type('Waist (cm)', '80');
      await type('Weight (kg)', '');

      await press('Save');

      await screen.findByText('Saved.');
      expect(puts(backend)).toEqual([{ waist: 80, weight: null }]);
      expect(backend.state.bodyMetrics).toMatchObject({
        height: 172,
        waist: 80,
        weight: null,
      });
    });

    it('saves a measurement from the extra ones', async () => {
      const backend = await openMeasurements();
      await press('More measurements');
      await type('Shoulder width (cm)', '44');

      await press('Save');

      await screen.findByText('Saved.');
      expect(puts(backend)).toEqual([{ shoulderWidth: 44 }]);
    });

    it('sends nothing, and says so, when nothing differs from what is saved', async () => {
      const backend = await openMeasurements({ saved: true });
      await screen.findByLabelText('Height (cm)');
      await type('Height (cm)', '173');
      await type('Height (cm)', '172');

      await press('Save');

      expect(await screen.findByText('Nothing new to save.')).toBeOnTheScreen();
      expect(puts(backend)).toEqual([]);
    });

    it('asks for a first measurement instead of sending an empty form', async () => {
      const backend = await openMeasurements();
      await screen.findByLabelText('Height (cm)');

      await press('Save');

      expect(
        await screen.findByText('Add at least one measurement.'),
      ).toBeOnTheScreen();
      expect(puts(backend)).toEqual([]);
    });

    it.each([
      ['letters', 'abc', 'Use numbers only, like 172 or 172.5.'],
      [
        'a number with letters after it',
        '12abc',
        'Use numbers only, like 172 or 172.5.',
      ],
      ['an exponent', '1e3', 'Use numbers only, like 172 or 172.5.'],
      [
        'thousands separators',
        '1,234.5',
        'Use numbers only, like 172 or 172.5.',
      ],
      ['a lone separator', ',', 'Use numbers only, like 172 or 172.5.'],
      ['a negative number', '-5', 'Use numbers only, like 172 or 172.5.'],
      ['too small a height', '20', 'Use a value between 50 and 260 cm.'],
      ['too tall a height', '300', 'Use a value between 50 and 260 cm.'],
    ])('explains %s and does not send it', async (_name, text, wording) => {
      const backend = await openMeasurements();

      await typeAndLeave('Height (cm)', text);

      expect(await screen.findByText(wording)).toBeOnTheScreen();
      await press('Save');
      expect(save()).toBeEnabled();
      expect(puts(backend)).toEqual([]);
    });

    it('does not scold a number that is still being typed', async () => {
      await openMeasurements();

      // "1" on its way to "172" is not yet a valid height, but the person is not done.
      await type('Height (cm)', '1');

      expect(screen.queryByText(/Use a value between/)).toBeNull();
    });

    it('points out every mistake at once when Save is pressed, even in fields not yet left', async () => {
      const backend = await openMeasurements();
      await type('Height (cm)', '300');
      await type('Weight (kg)', 'abc');

      await press('Save');

      expect(
        await screen.findByText('Use a value between 50 and 260 cm.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByText('Use numbers only, like 172 or 172.5.'),
      ).toBeOnTheScreen();
      expect(puts(backend)).toEqual([]);
    });

    it('clears the explanation once the value is fixed', async () => {
      await openMeasurements();
      await typeAndLeave('Height (cm)', '300');
      await screen.findByText('Use a value between 50 and 260 cm.');

      await type('Height (cm)', '172');

      expect(screen.queryByText(/Use a value between/)).toBeNull();
      expect(save()).toBeEnabled();
    });

    it('opens the extra measurements when one of them is wrong, so the mistake is not hidden', async () => {
      await openMeasurements();
      await press('More measurements');
      await typeAndLeave('Foot width (cm)', '99');
      await press('Fewer measurements');

      expect(
        await screen.findByText('Use a value between 4 and 20 cm.'),
      ).toBeOnTheScreen();
    });

    it('takes a value on the edge of the range', async () => {
      const backend = await openMeasurements();
      await type('Height (cm)', '50');
      await type('Weight (kg)', '400');

      await press('Save');

      await screen.findByText('Saved.');
      expect(puts(backend)).toEqual([{ height: 50, weight: 400 }]);
    });

    it('treats a field of only spaces as empty', async () => {
      await openMeasurements();

      await type('Height (cm)', '   ');
      await press('Save');

      expect(screen.queryByText(/numbers only/)).toBeNull();
      expect(
        await screen.findByText('Add at least one measurement.'),
      ).toBeOnTheScreen();
    });

    it('keeps what was typed, and says why, when saving fails', async () => {
      const backend = await openMeasurements();
      backend.fail('PUT /users/me/body-metrics', 'network');
      await type('Height (cm)', '172');

      await press('Save');

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('172');
      expect(save()).toBeEnabled();
      expect(screen.queryByText('Saved.')).toBeNull();
    });

    it('sends the person to the consent screen when it was withdrawn meanwhile, then back', async () => {
      const backend = await openMeasurements();
      await type('Height (cm)', '172');
      backend.state.bodyDataConsent = false;

      await press('Save');

      expect(
        await screen.findByRole('header', {
          name: 'Before we build your avatar',
        }),
      ).toBeOnTheScreen();
      await press('Allow and continue');
      expect(await screen.findByLabelText('Height (cm)')).toBeOnTheScreen();
      expect(backend.state.bodyMetrics).toBeNull();
    });
  });

  describe('deleting them', () => {
    let alert: jest.SpyInstance;

    beforeEach(() => {
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const buttons = (): AlertButton[] =>
      alert.mock.calls.at(-1)?.[2] as AlertButton[];

    it('is not offered when nothing is saved', async () => {
      await openMeasurements();
      await screen.findByLabelText('Height (cm)');

      expect(
        screen.queryByRole('button', { name: 'Delete my measurements' }),
      ).toBeNull();
    });

    it('asks first, names what goes, and sends nothing on Cancel', async () => {
      const backend = await openMeasurements({ saved: true });
      await press('Delete my measurements');

      const [title, message] = alert.mock.calls[0] as [string, string];
      expect(title).toBe('Delete your measurements?');
      expect(message).toMatch(/avatar and wardrobe stay/);
      expect(buttons().map(b => b.text)).toEqual(['Cancel', 'Delete']);
      await act(async () => buttons()[0]?.onPress?.());

      expect(backend.requests('DELETE', '/users/me/body-metrics')).toEqual([]);
      expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('172');
    });

    it('erases them on Delete and leaves an empty form', async () => {
      const backend = await openMeasurements({ saved: true });
      await press('Delete my measurements');

      await act(async () =>
        buttons()
          .find(b => b.style === 'destructive')
          ?.onPress?.(),
      );

      expect(
        await screen.findByText('Your measurements were deleted.'),
      ).toBeOnTheScreen();
      expect(backend.requests('DELETE', '/users/me/body-metrics')).toHaveLength(
        1,
      );
      expect(backend.state.bodyMetrics).toBeNull();
      expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('');
      expect(
        screen.queryByRole('button', { name: 'Delete my measurements' }),
      ).toBeNull();
    });

    it('says why and keeps them shown when deleting fails', async () => {
      const backend = await openMeasurements({ saved: true });
      backend.fail('DELETE /users/me/body-metrics', 'network');
      await press('Delete my measurements');

      await act(async () =>
        buttons()
          .find(b => b.style === 'destructive')
          ?.onPress?.(),
      );

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('172');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Delete my measurements' }),
        ).toBeEnabled(),
      );
    });

    it('also words a refusal from the server', async () => {
      const backend = await openMeasurements({ saved: true });
      backend.fail('DELETE /users/me/body-metrics', fail(429, 'RATE_LIMITED'));
      await press('Delete my measurements');

      await act(async () =>
        buttons()
          .find(b => b.style === 'destructive')
          ?.onPress?.(),
      );

      expect(
        await screen.findByText(
          'Too many attempts. Please wait a minute and try again.',
        ),
      ).toBeOnTheScreen();
    });
  });

  describe('when body data is switched off but measurements are still saved', () => {
    let alert: jest.SpyInstance;

    beforeEach(() => {
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const confirmDelete = async (): Promise<void> => {
      const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
      await act(async () =>
        buttons.find(b => b.style === 'destructive')?.onPress?.(),
      );
    };

    it('shows them read-only, without sending the person to the consent screen', async () => {
      await openMeasurements({ consent: false, saved: true });

      expect(
        await screen.findByText(
          'Height 172 cm · Weight 64.5 kg · Inseam 78 cm',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Height (cm)')).toBeNull();
      expect(
        screen.queryByRole('header', { name: 'Before we build your avatar' }),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Allow body data to edit' }),
      ).toBeOnTheScreen();
    });

    it('lets them be deleted, which needs no consent, and stays put afterwards', async () => {
      const backend = await openMeasurements({ consent: false, saved: true });
      await press('Delete my measurements');

      await confirmDelete();

      expect(
        await screen.findByText('Your measurements were deleted.'),
      ).toBeOnTheScreen();
      expect(backend.requests('DELETE', '/users/me/body-metrics')).toHaveLength(
        1,
      );
      expect(backend.state.bodyMetrics).toBeNull();
      expect(backend.requests('PUT')).toEqual([]);
      expect(
        screen.queryByRole('header', { name: 'Before we build your avatar' }),
      ).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Delete my measurements' }),
      ).toBeNull();
    });

    it('says why and keeps them when deleting fails', async () => {
      const backend = await openMeasurements({ consent: false, saved: true });
      backend.fail('DELETE /users/me/body-metrics', 'network');
      await press('Delete my measurements');

      await confirmDelete();

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(backend.state.bodyMetrics).not.toBeNull();
    });

    it('goes through the consent screen to edit them, and comes back to the form', async () => {
      await openMeasurements({ consent: false, saved: true });

      await press('Allow body data to edit');
      await screen.findByRole('header', {
        name: 'Before we build your avatar',
      });
      await press('Allow and continue');

      expect(await screen.findByLabelText('Height (cm)')).toHaveDisplayValue(
        '172',
      );
    });
  });
});
