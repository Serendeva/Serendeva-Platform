import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { navigationRef } from '../../../src/core/navigation/navigationRef';
import { renderSignedInApp } from '../../helpers/app';
import type { FakeBackend } from '../../helpers/backend';
import { fakeManipulator, pickerReturns } from '../../helpers/photos';

const CONSENT_PUT = 'PUT /users/me/consents/body-data';

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** Types a height into the photo screen: the form stays closed to "Create avatar" without one. */
async function enterHeight(text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText('Height (cm)'), text);
}

async function goBack(): Promise<void> {
  await act(async () => navigationRef.goBack());
}

/** Avatar tab -> "Create your avatar" -> the intro, with the consent answer already loaded. */
async function openIntro(): Promise<void> {
  await fireEvent.press(screen.getByRole('tab', { name: 'Avatar' }));
  await screen.findByRole('header', { name: 'Today’s outfit' });
  await press('Create your avatar');
  await screen.findByText('Your photos stay private');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled(),
  );
}

async function renderWithoutConsent(): Promise<FakeBackend> {
  return renderSignedInApp({
    prepare: backend => {
      backend.state.bodyDataConsent = false;
    },
  });
}

async function onConsentScreen(): Promise<void> {
  expect(
    await screen.findByRole('header', { name: 'Before we build your avatar' }),
  ).toBeOnTheScreen();
}

// The body-data consent flow in the real App, over HTTP to a fake backend.
describe('body-data consent', () => {
  describe('before the body scan', () => {
    it('goes straight to the photos when consent is already given', async () => {
      const backend = await renderSignedInApp();
      await openIntro();

      await press('Start');

      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole('header', { name: 'Before we build your avatar' }),
      ).toBeNull();
      expect(backend.requests('PUT')).toEqual([]);
    });

    it('asks first when consent has not been given, and says what happens to the data', async () => {
      await renderWithoutConsent();
      await openIntro();

      await press('Start');

      await onConsentScreen();
      expect(screen.getByText('Your avatar')).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Allow and continue' }),
      ).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Not now' })).toBeOnTheScreen();
      expect(screen.getByText(/withdraw.*in Profile/i)).toBeOnTheScreen();
      expect(
        screen.queryByRole('button', { name: 'Create avatar' }),
      ).toBeNull();
    });

    it('sends nothing for "Not now" and returns to the intro', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();

      await press('Not now');

      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
      expect(backend.requests('PUT')).toEqual([]);
      expect(
        screen.queryByRole('header', { name: 'Before we build your avatar' }),
      ).toBeNull();
    });

    it('allows, then continues to the photos with the intro behind it', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();

      await press('Allow and continue');

      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeOnTheScreen();
      expect(
        backend.requests('PUT', '/users/me/consents/body-data')[0]?.body,
      ).toEqual({
        granted: true,
      });
      expect(backend.state.bodyDataConsent).toBe(true);

      // Back from the photos lands on the intro, not on the consent screen.
      await goBack();
      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole('header', { name: 'Before we build your avatar' }),
      ).toBeNull();
    });

    it('does not ask again once consent is given', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();
      await press('Allow and continue');
      await screen.findByRole('button', { name: 'Create avatar' });
      await goBack();
      await screen.findByText('Your photos stay private');

      await press('Start');

      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeOnTheScreen();
      expect(backend.requests('PUT')).toHaveLength(1);
    });
  });

  describe('allowing', () => {
    it('stays on the screen with a message when the request fails, and can be tried again', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();
      backend.fail(CONSENT_PUT, 'network');

      await press('Allow and continue');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Can't reach Séréndeva. Check your connection and try again.",
      );
      expect(
        screen.queryByRole('button', { name: 'Create avatar' }),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Allow and continue' }),
      ).toBeEnabled();

      await press('Allow and continue');
      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeOnTheScreen();
      expect(backend.requests('PUT')).toHaveLength(2);
    });

    it('sends one request when the button is pressed again while it is busy', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();
      const release = backend.hold(CONSENT_PUT);
      const allow = screen.getByRole('button', { name: 'Allow and continue' });

      await fireEvent.press(allow);
      await fireEvent.press(allow);

      await waitFor(() => expect(backend.requests('PUT')).toHaveLength(1));
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Allow and continue' }),
        ).toBeBusy(),
      );
      expect(backend.requests('PUT')).toHaveLength(1);
      release();
      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeOnTheScreen();
      expect(backend.requests('PUT')).toHaveLength(1);
    });

    it('never navigates on if the person backed out while the request was running', async () => {
      const backend = await renderWithoutConsent();
      await openIntro();
      await press('Start');
      await onConsentScreen();
      const release = backend.hold(CONSENT_PUT);
      await fireEvent.press(
        screen.getByRole('button', { name: 'Allow and continue' }),
      );

      await press('Not now');
      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
      release();
      await waitFor(() => expect(backend.state.bodyDataConsent).toBe(true));

      expect(
        screen.queryByRole('button', { name: 'Create avatar' }),
      ).toBeNull();
      expect(screen.getByText('Your photos stay private')).toBeOnTheScreen();
    });
  });

  describe('when the API refuses the upload with CONSENT_REQUIRED', () => {
    async function reachCameraThenRevoke(): Promise<FakeBackend> {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp();
      await openIntro();
      // Consent was given when the intro asked; it is withdrawn elsewhere afterwards.
      backend.state.bodyDataConsent = false;
      await press('Start');
      await press('Choose front photo');
      await screen.findByLabelText('Front photo');
      return backend;
    }

    it('sends the person to the consent screen, then back to the photos', async () => {
      const backend = await reachCameraThenRevoke();

      await enterHeight('172');

      await press('Create avatar');

      await onConsentScreen();
      // The photos were deleted with the failed upload, so the camera is asked again, empty.
      await press('Allow and continue');
      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeDisabled();
      expect(screen.queryByLabelText('Front photo')).toBeNull();
      expect(backend.requests('PUT')).toHaveLength(1);
      expect(backend.requests('POST', '/avatar')).toHaveLength(1);

      // One camera in the stack: back lands on the intro.
      await goBack();
      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
    });

    it('forgets the cached "allowed" answer so the next check asks the server', async () => {
      const backend = await reachCameraThenRevoke();
      const reads = backend.requests('GET', '/users/me').length;

      await enterHeight('172');

      await press('Create avatar');
      await onConsentScreen();

      await waitFor(() =>
        expect(backend.requests('GET', '/users/me').length).toBeGreaterThan(
          reads,
        ),
      );
    });
  });
});
