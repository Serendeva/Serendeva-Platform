import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import { savedMetrics, type FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';

const ALLOWED_KEY = /^[A-Za-z0-9_.:-]{8,128}$/;

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function type(label: string, text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText(label), text);
}

/** Avatar tab -> "Create your avatar" -> the intro, with the consent answer loaded. */
async function openIntro(
  options: { consent?: boolean; saved?: boolean } = {},
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({
    prepare: b => {
      b.state.bodyDataConsent = options.consent ?? true;
      if (options.saved) b.state.bodyMetrics = savedMetrics();
    },
  });
  await fireEvent.press(screen.getByRole('tab', { name: 'Avatar' }));
  await screen.findByRole('header', { name: 'Today’s outfit' });
  await press('Create your avatar');
  await screen.findByText('Your photos stay private');
  return backend;
}

const avatarPosts = (backend: FakeBackend) =>
  backend.requests('POST', '/avatar');
const puts = (backend: FakeBackend) =>
  backend.requests('PUT', '/users/me/body-metrics');

// Making the avatar from typed-in measurements instead of photos, in the real App.
describe('avatar from measurements', () => {
  it('is offered next to the photos, with the photo path unchanged', async () => {
    await openIntro();

    expect(
      screen.getByRole('button', { name: 'Use my measurements instead' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Start' })).toBeOnTheScreen();
  });

  describe('with nothing saved yet', () => {
    it('asks for the measurements, then saves them and makes the avatar without photos', async () => {
      const backend = await openIntro();
      await press('Use my measurements instead');
      await screen.findByLabelText('Height (cm)');
      expect(
        screen.getByRole('button', { name: 'Save and make my avatar' }),
      ).toBeEnabled();
      await press('Save and make my avatar');
      expect(
        await screen.findByText('Add at least one measurement.'),
      ).toBeOnTheScreen();
      expect(puts(backend)).toEqual([]);
      expect(avatarPosts(backend)).toEqual([]);

      await type('Height (cm)', '172');
      await type('Chest (cm)', '90,5');
      await press('Save and make my avatar');

      // On the avatar's page, exactly as after the photos.
      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
      expect(puts(backend).map(request => request.body)).toEqual([
        { height: 172, chest: 90.5 },
      ]);
      const [post] = avatarPosts(backend);
      expect(avatarPosts(backend)).toHaveLength(1);
      // No photos: no body at all, and a key that lets a retry be recognised.
      expect(post?.body).toBeUndefined();
      expect(post?.headers['Idempotency-Key']).toMatch(ALLOWED_KEY);
      expect(backend.state.avatar?.status).toBe('GENERATING');
    });

    it('saves before it asks for the avatar, so the avatar is made from what was typed', async () => {
      const backend = await openIntro();
      await press('Use my measurements instead');
      await type('Height (cm)', '172');

      await press('Save and make my avatar');

      await screen.findByText('Making your avatar…');
      const order = backend
        .requests()
        .filter(
          r =>
            r.method !== 'GET' &&
            (r.path === '/avatar' || r.path === '/users/me/body-metrics'),
        )
        .map(r => `${r.method} ${r.path}`);
      expect(order).toEqual(['PUT /users/me/body-metrics', 'POST /avatar']);
    });
  });

  describe('with measurements already saved', () => {
    it('shows them to confirm, and makes the avatar without saving again', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');

      expect(
        await screen.findByText(
          'Height 172 cm · Weight 64.5 kg · Inseam 78 cm',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Height (cm)')).toBeNull();
      await press('Make my avatar');

      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
      expect(puts(backend)).toEqual([]);
      expect(avatarPosts(backend)).toHaveLength(1);
      expect(avatarPosts(backend)[0]?.body).toBeUndefined();
    });

    it('lets them be edited first, then saves only the change and makes the avatar', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');
      await press('Edit my measurements');

      expect(await screen.findByLabelText('Height (cm)')).toHaveDisplayValue(
        '172',
      );
      await type('Waist (cm)', '70');
      await press('Save and make my avatar');

      await screen.findByText('Making your avatar…');
      expect(puts(backend).map(request => request.body)).toEqual([
        { waist: 70 },
      ]);
      expect(avatarPosts(backend)).toHaveLength(1);
    });
  });

  describe('consent', () => {
    it('asks first, then comes back to the measurements for the avatar, not the plain form', async () => {
      await openIntro({ consent: false });

      await press('Use my measurements instead');
      expect(
        await screen.findByRole('header', {
          name: 'Before we build your avatar',
        }),
      ).toBeOnTheScreen();
      await press('Allow and continue');

      await screen.findByLabelText('Height (cm)');
      expect(
        screen.getByRole('button', { name: 'Save and make my avatar' }),
      ).toBeOnTheScreen();
    });

    it('sends the person back to the consent screen when it was withdrawn meanwhile, and keeps the avatar goal', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');
      await screen.findByText(/Height 172 cm/);
      backend.state.bodyDataConsent = false;

      await press('Make my avatar');
      await screen.findByRole('header', {
        name: 'Before we build your avatar',
      });
      await press('Allow and continue');

      expect(
        await screen.findByRole('button', { name: 'Make my avatar' }),
      ).toBeOnTheScreen();
    });
  });

  describe('when something goes wrong', () => {
    it('keeps what was saved, and retries only the avatar, with the same key', async () => {
      const backend = await openIntro();
      await press('Use my measurements instead');
      await type('Height (cm)', '172');
      backend.fail('POST /avatar', 'network');

      await press('Save and make my avatar');

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      // The measurements were saved, so what is shown now is the confirmation.
      expect(await screen.findByText('Height 172 cm')).toBeOnTheScreen();
      await press('Make my avatar');

      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
      expect(puts(backend)).toHaveLength(1);
      const posts = avatarPosts(backend);
      expect(posts).toHaveLength(2);
      expect(posts[1]?.headers['Idempotency-Key']).toBe(
        posts[0]?.headers['Idempotency-Key'],
      );
    });

    it('asks with a new key once the measurements it is made from have changed', async () => {
      const backend = await openIntro();
      await press('Use my measurements instead');
      await type('Height (cm)', '172');
      backend.fail('POST /avatar', 'network');
      await press('Save and make my avatar');
      await screen.findByText(
        "Can't reach Séréndeva. Check your connection and try again.",
      );

      // The first answer may have been lost on its way back, not refused: a retry with the same
      // key would be answered with the avatar made from the old numbers.
      await press('Edit my measurements');
      await type('Waist (cm)', '70');
      await press('Save and make my avatar');

      await screen.findByText('Making your avatar…');
      const [first, second] = avatarPosts(backend);
      expect(second?.headers['Idempotency-Key']).toMatch(ALLOWED_KEY);
      expect(second?.headers['Idempotency-Key']).not.toBe(
        first?.headers['Idempotency-Key'],
      );
    });

    it('does not ask for an avatar when the measurements could not be saved', async () => {
      const backend = await openIntro();
      await press('Use my measurements instead');
      await type('Height (cm)', '172');
      backend.fail('PUT /users/me/body-metrics', 'network');

      await press('Save and make my avatar');

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      expect(avatarPosts(backend)).toEqual([]);
      // Still the form, with what was typed, ready for another try.
      expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('172');
      expect(
        screen.getByRole('button', { name: 'Save and make my avatar' }),
      ).toBeEnabled();
    });

    it('says an avatar is already being made', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');
      await screen.findByText(/Height 172 cm/);
      backend.fail('POST /avatar', fail(409, 'AVATAR_NOT_READY'));

      await press('Make my avatar');

      expect(await screen.findByText(/already being made/)).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Make my avatar' }),
      ).toBeEnabled();
    });

    it('says the measurements must be saved when the API finds none', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');
      await screen.findByText(/Height 172 cm/);
      backend.fail('POST /avatar', fail(400, 'VALIDATION_ERROR'));

      await press('Make my avatar');

      expect(
        await screen.findByText(
          'Save your measurements first, then make your avatar.',
        ),
      ).toBeOnTheScreen();
    });

    it('does not start a second avatar from a second press while one is being sent', async () => {
      const backend = await openIntro({ saved: true });
      await press('Use my measurements instead');
      await screen.findByText(/Height 172 cm/);
      const release = backend.hold('POST /avatar');

      const button = screen.getByRole('button', { name: 'Make my avatar' });
      await fireEvent.press(button);
      await fireEvent.press(button);
      release();

      await screen.findByText('Making your avatar…');
      await waitFor(() => expect(avatarPosts(backend)).toHaveLength(1));
    });
  });
});
