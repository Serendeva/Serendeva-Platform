import { File } from 'expo-file-system';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR, type FakeBackend } from '../../helpers/backend';
import { localFiles } from '../../helpers/files';
import { fail } from '../../helpers/http';
import {
  fakeManipulator,
  pickerReturns,
  PREPARED_URI,
} from '../../helpers/photos';

/** Presses a button, waiting for it to appear (screens here load their data first). */
async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** Types a height into the photo screen's height field. */
async function enterHeight(text: string): Promise<void> {
  await fireEvent.changeText(await screen.findByLabelText('Height (cm)'), text);
}

/** Presses "Start" once the app knows whether body data is allowed (until then it is busy). */
async function startScan(): Promise<void> {
  const start = await screen.findByRole('button', { name: 'Start' });
  await waitFor(() => expect(start).toBeEnabled());
  await fireEvent.press(start);
}

async function openTryOn(): Promise<void> {
  await fireEvent.press(screen.getByRole('tab', { name: 'Avatar' }));
  await screen.findByRole('header', { name: 'Today’s outfit' });
}

/** Stands in for the 5 s poll: ask for the avatar again now. */
async function poll(): Promise<void> {
  await act(() => queryClient.refetchQueries({ queryKey: ['avatar', 'me'] }));
}

function finishGeneration(backend: FakeBackend): void {
  backend.state.avatar = READY_AVATAR;
}

async function confirmAlert(alert: jest.SpyInstance): Promise<void> {
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  await act(async () =>
    buttons.find(b => b.style === 'destructive')?.onPress?.(),
  );
}

// Avatar creation and the Avatar tab in the real App, over HTTP to a fake backend.
// Only the GPU scene is replaced (see jest.setup.ts).
describe('avatar and try-on', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('creating an avatar', () => {
    it('goes from the Avatar tab through consent and photos to a generated 3D avatar', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp({
        prepare: b => {
          b.state.bodyDataConsent = false;
        },
      });
      await openTryOn();

      await press('Create your avatar');
      expect(
        await screen.findByText('Your photos stay private'),
      ).toBeOnTheScreen();
      await startScan();
      await press('Allow and continue');
      expect(
        backend.requests('PUT', '/users/me/consents/body-data'),
      ).toHaveLength(1);

      expect(
        await screen.findByRole('button', { name: 'Create avatar' }),
      ).toBeDisabled();
      await press('Choose front photo');
      expect(await screen.findByLabelText('Front photo')).toBeOnTheScreen();
      await enterHeight('172');
      await press('Create avatar');

      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
      const upload = backend.requests('POST', '/avatar')[0]?.body as {
        parts: [string, unknown][];
      };
      // A File part, not the { uri, name, type } object Expo SDK 57's fetch cannot encode.
      expect(upload.parts).toEqual([
        ['heightCm', '172'],
        ['frontPhoto', expect.any(File)],
      ]);
      // Body photos never outlive the upload.
      expect(localFiles().has(PREPARED_URI)).toBe(false);

      finishGeneration(backend);
      await poll();

      expect(
        await screen.findByLabelText(
          'Your avatar in 3D. Drag sideways to turn it.',
        ),
      ).toBeOnTheScreen();
      expect(File.downloadFileAsync).toHaveBeenCalledWith(
        READY_AVATAR.meshUrl,
        expect.anything(),
      );
      expect(
        screen.getByLabelText(
          /^3D scene: file:\/\/\/cache\/avatar-models\/av_1-\d+\.glb$/,
        ),
      ).toBeOnTheScreen();
    });

    it('sends the optional side photo as well when one is taken', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp();
      await openTryOn();
      await press('Create your avatar');
      await startScan();
      await screen.findByRole('button', { name: 'Create avatar' });

      await press('Choose front photo');
      await screen.findByLabelText('Front photo');
      await press('Choose side photo');
      await screen.findByLabelText('Side (optional) photo');
      await enterHeight('172');
      await press('Create avatar');

      await screen.findByText('Making your avatar…');
      const upload = backend.requests('POST', '/avatar')[0]?.body as {
        parts: [string, unknown][];
      };
      expect(upload.parts.map(([name]) => name)).toEqual([
        'heightCm',
        'frontPhoto',
        'sidePhoto',
      ]);
      expect([...localFiles()].filter(uri => uri.endsWith('.jpg'))).toEqual([]);
    });

    it('asks for a height before the photos go, and refuses one the API would refuse', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp();
      await openTryOn();
      await press('Create your avatar');
      await startScan();
      await press('Choose front photo');
      await screen.findByLabelText('Front photo');
      const create = await screen.findByRole('button', {
        name: 'Create avatar',
      });

      // A photo alone is not enough: no height, no upload.
      expect(create).toBeDisabled();

      // Typos the API would refuse (it accepts 50 to 250 cm) are caught on the device, with the reason shown.
      for (const typo of ['20', '1720', 'tall', '17 2']) {
        await enterHeight(typo);
        expect(
          await screen.findByText('Enter a height between 50 and 250 cm.'),
        ).toBeOnTheScreen();
        expect(create).toBeDisabled();
      }

      // A decimal comma is a normal way to write a height; the server gets a decimal point.
      await enterHeight('172,5');
      expect(screen.queryByText(/Enter a height between/)).toBeNull();
      await waitFor(() => expect(create).toBeEnabled());
      await fireEvent.press(create);

      await screen.findByText('Making your avatar…');
      const upload = backend.requests('POST', '/avatar')[0]?.body as {
        parts: [string, unknown][];
      };
      expect(upload.parts[0]).toEqual(['heightCm', '172.5']);
    });

    it('deletes photos that were taken but never uploaded when the person leaves', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      await renderSignedInApp();
      await openTryOn();
      await press('Create your avatar');
      await startScan();
      await press('Choose front photo');
      await screen.findByLabelText('Front photo');
      expect(localFiles().has(PREPARED_URI)).toBe(true);

      await act(async () => screen.unmount());

      expect(localFiles().has(PREPARED_URI)).toBe(false);
    });

    it('explains a failed upload, and asks for new photos (the old ones are already gone)', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp();
      backend.fail('POST /avatar', fail(409, 'AVATAR_NOT_READY', 'busy'));
      await openTryOn();
      await press('Create your avatar');
      await startScan();
      await press('Choose front photo');
      await screen.findByLabelText('Front photo');

      await enterHeight('172');

      await press('Create avatar');

      expect(
        await screen.findByText(/already being made.*take the photos again/),
      ).toBeOnTheScreen();
      expect(screen.queryByLabelText('Front photo')).toBeNull();
      expect(localFiles().has(PREPARED_URI)).toBe(false);
    });

    it('tells a person with no saved height where to add it when the photos are refused for a missing height', async () => {
      pickerReturns(3024, 4032);
      fakeManipulator(3024, 4032);
      const backend = await renderSignedInApp();
      backend.fail(
        'POST /avatar',
        fail(400, 'AVATAR_HEIGHT_REQUIRED', 'Your height is needed.'),
      );
      await openTryOn();
      await press('Create your avatar');
      await startScan();
      await press('Choose front photo');
      await screen.findByLabelText('Front photo');

      await enterHeight('172');

      await press('Create avatar');

      expect(
        await screen.findByText(/Check your height \(in centimetres\)/),
      ).toBeOnTheScreen();
      expect(screen.queryByText('AVATAR_HEIGHT_REQUIRED')).toBeNull();
    });
  });

  describe('Avatar tab', () => {
    it('shows progress while the avatar is being made', async () => {
      await renderSignedInApp({
        avatar: { ...READY_AVATAR, status: 'GENERATING', meshUrl: null },
      });
      await openTryOn();

      expect(await screen.findByText('Making your avatar…')).toBeOnTheScreen();
    });

    it('offers new photos when generation failed', async () => {
      await renderSignedInApp({
        avatar: { ...READY_AVATAR, status: 'FAILED', meshUrl: null },
      });
      await openTryOn();

      expect(
        await screen.findByText('We couldn’t make your avatar'),
      ).toBeOnTheScreen();
      await press('Take new photos');
      expect(await screen.findByText('Create your avatar')).toBeOnTheScreen();
    });

    it('builds a look from ready garments, one per category, and offers to save it', async () => {
      await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();
      await screen.findByLabelText(
        'Your avatar in 3D. Drag sideways to turn it.',
      );

      // Only garments that finished processing can be picked.
      expect(
        await screen.findByRole('button', { name: 'Blue Oxford Shirt' }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Striped Polo' })).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Untitled item' }),
      ).toBeNull();

      await press('Blue Oxford Shirt');
      await press('Indigo Slim Jeans');
      expect(screen.getByText('Tops · Blue Oxford Shirt')).toBeOnTheScreen();
      expect(screen.getByText('Bottoms · Indigo Slim Jeans')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Save look' })).toBeEnabled();

      await press('Black Crew Tee');
      expect(screen.queryByText('Tops · Blue Oxford Shirt')).toBeNull();
      expect(screen.getByText('Tops · Black Crew Tee')).toBeOnTheScreen();

      await press('Clear');
      expect(screen.queryByText('Your look')).toBeNull();
    });

    it('lets the model download be retried when it fails', async () => {
      jest
        .mocked(File.downloadFileAsync)
        .mockRejectedValueOnce(new Error('offline'));
      await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();

      expect(
        await screen.findByText('Couldn’t load your avatar.'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(
        await screen.findByLabelText(
          'Your avatar in 3D. Drag sideways to turn it.',
        ),
      ).toBeOnTheScreen();
    });
  });

  describe('Today’s outfit', () => {
    it('shows the best match with its pieces and a Try on button', async () => {
      await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(
        screen.getByLabelText('Pieces: Blue Oxford Shirt, Camel Chinos'),
      ).toBeOnTheScreen();
      // The design has a weather line; there is no weather source, so it says so.
      expect(screen.getByText('Weather isn’t connected yet')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Try on' })).toBeEnabled();
      // The avatar stage says where the avatar is.
      expect(screen.getByText('Ready')).toBeOnTheScreen();
    });

    it('says the outfit is being chosen while the AI works', async () => {
      await renderSignedInApp({
        avatar: READY_AVATAR,
        prepare: b => {
          b.state.suggestions.mode = 'generating';
        },
      });
      await openTryOn();

      expect(
        await screen.findByText(
          'Choosing from your wardrobe. This can take a minute.',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull();
    });

    it('sends a person with no outfit to their wardrobe', async () => {
      await renderSignedInApp({
        avatar: READY_AVATAR,
        prepare: b => {
          b.state.suggestions.mode = 'empty';
        },
      });
      await openTryOn();

      expect(
        await screen.findByText('No outfit for today yet'),
      ).toBeOnTheScreen();
      await press('Open wardrobe');
      expect(
        await screen.findByRole('header', { name: 'Wardrobe' }),
      ).toBeOnTheScreen();
    });

    it('explains a failure to load it, and recovers on retry', async () => {
      const backend = await renderSignedInApp({
        avatar: READY_AVATAR,
        prepare: b => b.fail('GET /outfits/suggestions/daily', 'network'),
      });
      await openTryOn();

      expect(
        await screen.findByText('Couldn’t load today’s outfit'),
      ).toBeOnTheScreen();
      // The avatar is still there: one failure does not blank the screen.
      expect(
        await screen.findByLabelText(
          'Your avatar in 3D. Drag sideways to turn it.',
        ),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByText('Smart casual')).toBeOnTheScreen();
      expect(
        backend.requests('GET', '/outfits/suggestions/daily'),
      ).toHaveLength(2);
    });

    it('refreshes from the header', async () => {
      const backend = await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();
      await screen.findByText('Smart casual');

      await press('Refresh today’s outfit');

      await waitFor(() =>
        expect(
          backend.requests('GET', '/outfits/suggestions/daily'),
        ).toHaveLength(2),
      );
    });
  });

  describe('managing the avatar', () => {
    it('deletes the avatar after confirmation, along with its downloaded model', async () => {
      const alert = jest
        .spyOn(Alert, 'alert')
        .mockImplementation(() => undefined);
      const backend = await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();
      await screen.findByLabelText(
        'Your avatar in 3D. Drag sideways to turn it.',
      );
      await press('Your avatar');
      await screen.findByRole('button', { name: 'Delete avatar' });
      await waitFor(() =>
        expect(
          [...localFiles()].some(uri => uri.includes('avatar-models')),
        ).toBe(true),
      );

      await press('Delete avatar');
      expect(backend.requests('DELETE', '/avatar')).toEqual([]);
      await confirmAlert(alert);

      expect(await screen.findByText('No avatar yet')).toBeOnTheScreen();
      expect(backend.requests('DELETE', '/avatar')).toHaveLength(1);
      expect([...localFiles()].some(uri => uri.includes('avatar-models'))).toBe(
        false,
      );
    });

    it('goes back to the tab with Looks right', async () => {
      await renderSignedInApp({ avatar: READY_AVATAR });
      await openTryOn();
      await press('Your avatar');

      await press('Looks right');

      expect(
        await screen.findByRole('header', { name: 'Today’s outfit' }),
      ).toBeOnTheScreen();
    });

    it('cannot start a second generation while one is running', async () => {
      await renderSignedInApp({
        avatar: { ...READY_AVATAR, status: 'GENERATING', meshUrl: null },
      });
      await openTryOn();
      await press('Your avatar');

      expect(
        await screen.findByRole('button', { name: 'Retake photos' }),
      ).toBeDisabled();
      expect(
        screen.getByRole('button', { name: 'Looks right' }),
      ).toBeDisabled();
    });
  });
});
