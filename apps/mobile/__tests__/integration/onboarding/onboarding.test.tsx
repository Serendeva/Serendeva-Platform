import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { SWATCH_COLOURS } from '../../../src/design-system';
import {
  onboardingKey,
  resetOnboardingForTests,
} from '../../../src/features/onboarding';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR, type FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';
import {
  cameraPermission,
  fakeManipulator,
  pickerReturns,
} from '../../helpers/photos';

// A tapped push is only listened to in a real build, not in Expo Go.
jest.mock('expo', () => ({
  ...jest.requireActual<object>('expo'),
  isRunningInExpoGo: jest.fn(() => false),
}));

const FLAG = onboardingKey('usr_1');
const TAP = 'expo.modules.notifications.actions.DEFAULT';
const [, , , , , RED] = SWATCH_COLOURS;

/** A person with nothing yet, who has not been welcomed on this phone. */
function renderNewPerson(
  options: Parameters<typeof renderSignedInApp>[0] = {},
): Promise<FakeBackend> {
  return renderSignedInApp({
    garments: [],
    hasSeenOnboarding: false,
    landsOnWardrobe: false,
    ...options,
  });
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

async function welcomed(): Promise<void> {
  await screen.findByRole('header', { name: 'Welcome to Séréndeva' });
}

async function toStep(title: string): Promise<void> {
  await screen.findByRole('header', { name: title });
}

/** Past the welcome to "Your style". */
async function toStyle(): Promise<void> {
  await welcomed();
  await press('Get started');
  await toStep('Your style');
}

const flag = (): Promise<string | null> => SecureStore.getItemAsync(FLAG);
const puts = (backend: FakeBackend) =>
  backend.requests('PUT', '/users/me/preferences');

// The first-run flow in the real App, over HTTP to a fake backend.
describe('first-run onboarding', () => {
  describe('who sees it', () => {
    it('welcomes a signed-in person with no garments and no avatar, with its steps and a privacy line', async () => {
      await renderNewPerson();

      await welcomed();
      expect(screen.getByText('Digitise your wardrobe')).toBeOnTheScreen();
      expect(screen.getByText('See yourself in outfits')).toBeOnTheScreen();
      expect(screen.getByText('Get daily suggestions')).toBeOnTheScreen();
      expect(
        screen.getByText('Your body data stays private.'),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('progressbar', { name: 'Step 1 of 5' }),
      ).toBeOnTheScreen();
      // Nothing to go back to on the first step.
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });

    it('never shows to someone who already has garments, and does not ask again next time', async () => {
      await renderSignedInApp({ hasSeenOnboarding: false });

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      await waitFor(async () => expect(await flag()).toBe('1'));
      expect(
        screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
      ).toBeNull();
    });

    it('never shows to someone who has an avatar but no garments', async () => {
      await renderSignedInApp({
        garments: [],
        avatar: READY_AVATAR,
        hasSeenOnboarding: false,
        landsOnWardrobe: false,
      });

      await waitFor(async () => expect(await flag()).toBe('1'));
      expect(
        screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
      ).toBeNull();
    });

    it('does not show again once it has been seen', async () => {
      const backend = await renderSignedInApp({
        garments: [],
        landsOnWardrobe: false,
      });

      await screen.findByRole('header', { name: 'Wardrobe' });
      expect(
        screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
      ).toBeNull();
      // It does not even look: the flag is all it needs.
      expect(backend.requests('GET', '/avatar')).toHaveLength(0);
    });

    it('welcomes each account once: another account seen on this phone changes nothing', async () => {
      await SecureStore.setItemAsync(onboardingKey('usr_other'), '1');
      await renderNewPerson();

      await welcomed();
    });

    it.each([
      ['the wardrobe totals', 'GET /wardrobe/stats'],
      ['the avatar', 'GET /avatar'],
    ])(
      'stays out of the way, and the app stays usable, when %s cannot be read',
      async (_name, route) => {
        await renderNewPerson({
          prepare: b => b.fail(route, fail(500, 'INTERNAL'), 3),
        });

        expect(
          await screen.findByRole('header', { name: 'Wardrobe' }),
        ).toBeOnTheScreen();
        expect(
          screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
        ).toBeNull();
        // Not shown is not the same as seen: next launch looks again.
        expect(await flag()).toBeNull();
      },
    );

    it('does not take over a screen a tapped push has already opened', async () => {
      jest
        .mocked(Notifications.getLastNotificationResponse)
        .mockReturnValueOnce({
          actionIdentifier: TAP,
          notification: {
            request: {
              identifier: 'n1',
              content: { data: { type: 'garment', targetId: 'gar_pushed' } },
            },
          },
        } as never);
      const backend = await renderNewPerson();

      await waitFor(() =>
        expect(backend.requests('GET', '/avatar').length).toBeGreaterThan(0),
      );
      await waitFor(() =>
        expect(
          backend.requests('GET', '/wardrobe/garments/gar_pushed'),
        ).not.toHaveLength(0),
      );
      expect(
        screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
      ).toBeNull();
      expect(await flag()).toBeNull();
    });
  });

  describe('leaving it', () => {
    it('skipping goes to the app, saves nothing, and is remembered for the next launch', async () => {
      const backend = await renderNewPerson();
      await welcomed();

      await press('Skip for now');

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      expect(await flag()).toBe('1');
      expect(puts(backend)).toEqual([]);

      // A new launch of the same phone and account: read from the keychain, not remembered in memory.
      await screen.unmount();
      resetOnboardingForTests();
      await renderNewPerson();
      await screen.findByRole('header', { name: 'Wardrobe' });
      expect(
        screen.queryByRole('header', { name: 'Welcome to Séréndeva' }),
      ).toBeNull();
    });

    it('can be skipped from any step but the last', async () => {
      await renderNewPerson();
      await toStyle();

      await press('Skip for now');

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      expect(await flag()).toBe('1');
    });

    it('is not remembered while it is still open: closing the app mid-way shows it again', async () => {
      await renderNewPerson();
      await toStyle();

      expect(await flag()).toBeNull();
    });

    it('going back a step shows the one before, with its progress', async () => {
      await renderNewPerson();
      await toStyle();
      expect(
        screen.getByRole('progressbar', { name: 'Step 2 of 5' }),
      ).toBeOnTheScreen();

      await press('Back');

      await welcomed();
      expect(
        screen.getByRole('progressbar', { name: 'Step 1 of 5' }),
      ).toBeOnTheScreen();
    });
  });

  describe('your style', () => {
    it('saves what was chosen with Continue, and only that', async () => {
      const backend = await renderNewPerson();
      await toStyle();

      await fireEvent.press(
        await screen.findByRole('button', { name: 'Sporty', selected: false }),
      );
      await fireEvent.press(
        screen.getByRole('checkbox', { name: 'Red', checked: false }),
      );
      await press('Continue');

      await toStep('Add your first piece');
      expect(puts(backend).map(request => request.body)).toEqual([
        { preferredStyles: ['SPORTY'], dislikedColors: [RED?.hex] },
      ]);
    });

    it('sends nothing, and moves on, when nothing was chosen', async () => {
      const backend = await renderNewPerson();
      await toStyle();

      await press('Continue');

      await toStep('Add your first piece');
      expect(puts(backend)).toEqual([]);
    });

    it('starts from what is already saved and sends only what changed', async () => {
      const backend = await renderNewPerson({
        prepare: b => {
          b.state.preferences = {
            preferredStyles: ['FORMAL'],
            dislikedColors: [],
            updatedAt: '2026-10-23T08:00:00.000Z',
          };
        },
      });
      await toStyle();
      expect(
        await screen.findByRole('button', { name: 'Formal', selected: true }),
      ).toBeOnTheScreen();

      await fireEvent.press(
        screen.getByRole('checkbox', { name: 'Red', checked: false }),
      );
      await press('Continue');

      await toStep('Add your first piece');
      expect(puts(backend).map(request => request.body)).toEqual([
        { dislikedColors: [RED?.hex] },
      ]);
    });

    it('saves nothing when skipped after choosing', async () => {
      const backend = await renderNewPerson();
      await toStyle();
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Sporty', selected: false }),
      );

      await press('Skip for now');

      await screen.findByRole('header', { name: 'Wardrobe' });
      expect(puts(backend)).toEqual([]);
    });

    it('says why it could not save, stays on the step, and can still be skipped', async () => {
      const backend = await renderNewPerson();
      await toStyle();
      backend.fail('PUT /users/me/preferences', fail(429, 'RATE_LIMITED'));
      await fireEvent.press(
        await screen.findByRole('button', { name: 'Sporty', selected: false }),
      );

      await press('Continue');

      expect(
        await screen.findByText(
          'Too many attempts. Please wait a minute and try again.',
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'Sporty', selected: true }),
      ).toBeOnTheScreen();
      await press('Skip for now');
      await screen.findByRole('header', { name: 'Wardrobe' });
    });

    it('does not trap the person when the saved preferences cannot be read', async () => {
      await renderNewPerson({
        prepare: b => b.fail('GET /users/me/preferences', 'network', 2),
      });
      await toStyle();

      expect(
        await screen.findByText(
          "Can't reach Séréndeva. Check your connection and try again.",
        ),
      ).toBeOnTheScreen();
      await press('Next');
      await toStep('Add your first piece');
    });
  });

  describe('add your first piece', () => {
    it('opens the Add garment screen, and ticks the step once one is added', async () => {
      cameraPermission(true);
      pickerReturns(1200, 900);
      fakeManipulator(1200, 900);
      await renderNewPerson();
      await toStyle();
      await press('Continue');
      await toStep('Add your first piece');
      expect(screen.queryByText('Your first piece is added.')).toBeNull();

      await press('Add garment');
      await screen.findByText('Lay it flat on a plain surface');
      await press('Choose from gallery');
      await screen.findByLabelText('Selected photo');
      await press('Add garment');
      await screen.findByLabelText('Untitled item, Removing the background…');
      await press('Back');

      await toStep('Add your first piece');
      expect(
        await screen.findByText('Your first piece is added.'),
      ).toBeOnTheScreen();
      // The step moves on from the tick.
      expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
      await press('Continue');
      await toStep('Make your avatar');
    });

    it('moves on with "Not now" when nothing is added', async () => {
      await renderNewPerson();
      await toStyle();
      await press('Continue');
      await toStep('Add your first piece');

      await press('Not now');

      await toStep('Make your avatar');
    });
  });

  describe('make your avatar', () => {
    async function toAvatar(): Promise<void> {
      await toStyle();
      await press('Continue');
      await press('Not now');
      await toStep('Make your avatar');
    }

    it('says what it needs, and opens the avatar screens without ending the flow', async () => {
      await renderNewPerson();
      await toAvatar();
      expect(screen.getByText(/needs your permission/)).toBeOnTheScreen();

      await press('Make avatar');
      await screen.findByText('Your photos stay private');

      // Opening the avatar screens is not leaving the flow.
      expect(await flag()).toBeNull();
    });

    it('finishes at "You’re all set" and opens the app, remembered', async () => {
      await renderNewPerson();
      await toAvatar();

      await press('Not now');
      await toStep('You’re all set');
      expect(
        screen.getByRole('progressbar', { name: 'Step 5 of 5' }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Skip for now' })).toBeNull();
      await press('Start exploring');

      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
      expect(await flag()).toBe('1');
    });

    it('is remembered even when the avatar screens take over the stack and leave it', async () => {
      await renderNewPerson({
        prepare: b => {
          b.state.bodyMetrics = {
            id: 'bm_1',
            height: 172,
            weight: 64.5,
            chest: null,
            waist: null,
            hips: null,
            shoulderWidth: null,
            armLength: null,
            inseam: null,
            neckCirc: null,
            footLength: null,
            footWidth: null,
            source: 'manual',
            confidence: null,
            updatedAt: '2026-10-22T09:00:00.000Z',
          };
        },
      });
      await toAvatar();
      await press('Make avatar');
      await press('Use my measurements instead');
      await press('Make my avatar');

      // The avatar's own page now sits straight on the app; the flow behind it is gone.
      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
      expect(await flag()).toBe('1');
    });
  });
});
