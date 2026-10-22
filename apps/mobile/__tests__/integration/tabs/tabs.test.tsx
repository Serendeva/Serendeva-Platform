import { fireEvent, screen } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR } from '../../helpers/backend';

// Jest has no app.config.ts-derived Expo config; give the app the version a build would have.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.1.0' } },
}));

async function openTab(label: string): Promise<void> {
  await fireEvent.press(screen.getByRole('tab', { name: label }));
}

// The tabs that are not features of their own yet, and Profile, in the real App.
describe('tabs', () => {
  it('gives every tab the same kind of title', async () => {
    await renderSignedInApp();

    for (const [tab, title] of [
      ['Outfits', 'Outfits'],
      ['Avatar', 'Try on'],
      ['Calendar', 'Calendar'],
      ['Profile', 'Profile'],
      ['Wardrobe', 'Wardrobe'],
    ] as const) {
      await openTab(tab);
      expect(
        await screen.findByRole('header', { name: title }),
      ).toBeOnTheScreen();
    }
  });

  describe('Outfits', () => {
    it('says suggestions are coming, and sends the person to build a look meanwhile', async () => {
      await renderSignedInApp();
      await openTab('Outfits');

      expect(
        await screen.findByText('Outfit ideas are on the way'),
      ).toBeOnTheScreen();
      await fireEvent.press(
        screen.getByRole('button', { name: 'Build a look' }),
      );

      expect(
        await screen.findByRole('header', { name: 'Try on' }),
      ).toBeOnTheScreen();
    });
  });

  describe('Calendar', () => {
    it('no longer shows a made-up sample event', async () => {
      await renderSignedInApp();
      await openTab('Calendar');

      expect(
        await screen.findByText('Your plans will appear here'),
      ).toBeOnTheScreen();
      expect(screen.queryByText('Wedding Event')).toBeNull();
    });
  });

  describe('Profile', () => {
    it('shows the account, wardrobe totals, avatar state and app version', async () => {
      await renderSignedInApp();
      await openTab('Profile');

      expect(await screen.findByText('Ada Lovelace')).toBeOnTheScreen();
      // The seed wardrobe: 14 pieces across 7 categories (one still uncategorised).
      expect(await screen.findByLabelText('Items: 14')).toBeOnTheScreen();
      expect(screen.getByLabelText('Categories: 7')).toBeOnTheScreen();
      expect(await screen.findByLabelText('Avatar: None')).toBeOnTheScreen();
      expect(screen.getByText('Séréndeva 0.1.0')).toBeOnTheScreen();
    });

    it('opens avatar creation when there is no avatar yet', async () => {
      await renderSignedInApp();
      await openTab('Profile');

      await fireEvent.press(
        await screen.findByRole('button', { name: 'Avatar: None' }),
      );

      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
    });

    it('opens the avatar when there is one', async () => {
      await renderSignedInApp({ avatar: READY_AVATAR });
      await openTab('Profile');

      await fireEvent.press(
        await screen.findByRole('button', { name: 'Avatar: Ready' }),
      );

      expect(
        await screen.findByRole('button', { name: 'Delete avatar' }),
      ).toBeOnTheScreen();
    });

    it('shows a dash rather than a wrong number when totals cannot be loaded', async () => {
      await renderSignedInApp({
        prepare: backend => backend.fail('GET /wardrobe/stats', 'network', 10),
      });
      await openTab('Profile');

      expect(await screen.findByLabelText('Items: unknown')).toBeOnTheScreen();
    });
  });
});
