import type { OutfitResponse } from '@serendeva/types';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderSignedInApp } from '../../helpers/app';
import {
  READY_AVATAR,
  TRY_ON_PREVIEW_URL,
  type FakeBackend,
} from '../../helpers/backend';
import { fail } from '../../helpers/http';
import { acceptConnection, serverEmits } from '../../helpers/socket';

const TRY_ON = 'POST /avatar/try-on';

async function openTryOn(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Avatar' }));
  await screen.findByRole('header', { name: 'Today’s outfit' });
}

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

/** The job finishes on the server: the render is made, and the job says so. */
function finishRender(backend: FakeBackend): void {
  backend.state.tryOn.isRendered = true;
  backend.state.tryOn.job = { status: 'COMPLETED', error: null };
}

async function renderOnAvatarTab(
  prepare?: (backend: FakeBackend) => void,
): Promise<FakeBackend> {
  const backend = await renderSignedInApp({ avatar: READY_AVATAR, prepare });
  await openTryOn();
  await screen.findByText('Smart casual');
  return backend;
}

// "Try on" for today's outfit in the real App, over HTTP to a fake backend.
describe('try on today’s outfit', () => {
  it('shows the picture at once when the render is already made', async () => {
    const backend = await renderOnAvatarTab(b => {
      b.state.tryOn.isRendered = true;
    });

    await press('Try on');

    expect(
      await screen.findByLabelText('Your avatar wearing Smart casual'),
    ).toHaveProp('source', { uri: TRY_ON_PREVIEW_URL });
    expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull();
    // The initial action requests only the picture; the 3D scene is an explicit follow-up.
    expect(backend.requests('POST', '/avatar/try-on')[0]?.body).toEqual({
      outfitId: 'out_smart',
      output: 'PREVIEW',
    });
    expect(backend.requests('GET', '/jobs/job_try_1')).toHaveLength(0);
  });

  it('follows the job while it is made, then shows the picture when the server announces it', async () => {
    const backend = await renderOnAvatarTab();
    await acceptConnection();

    await press('Try on');

    expect(
      await screen.findByLabelText(
        'Putting it on your avatar, This usually takes about 30 seconds.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try on' })).toBeDisabled();

    finishRender(backend);
    await serverEmits('job:completed', {
      jobId: 'job_try_1',
      type: 'avatar:render-try-on',
      entityId: 'out_smart',
    });

    expect(
      await screen.findByLabelText('Your avatar wearing Smart casual'),
    ).toHaveProp('source', { uri: TRY_ON_PREVIEW_URL });
    expect(screen.queryByText('Putting it on your avatar')).toBeNull();
    // The picture comes from the outfit's current render, not from the finished job's own URLs.
    expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(2);
  });

  it('lets the person look again by hand', async () => {
    const backend = await renderOnAvatarTab();
    await press('Try on');
    await screen.findByText('Putting it on your avatar');

    finishRender(backend);
    await press('Check again');

    expect(
      await screen.findByLabelText('Your avatar wearing Smart casual'),
    ).toBeOnTheScreen();
  });

  it('says the render failed with the server’s wording, and Try on asks again', async () => {
    const backend = await renderOnAvatarTab();
    await press('Try on');
    await screen.findByText('Putting it on your avatar');

    backend.state.tryOn.job = {
      status: 'FAILED',
      error: {
        code: 'LANDMARKS_NOT_FOUND',
        message: 'We couldn’t find the garment’s edges.',
      },
    };
    await press('Check again');

    expect(await screen.findByText('Couldn’t try it on')).toBeOnTheScreen();
    expect(
      screen.getByText('We couldn’t find the garment’s edges.'),
    ).toBeOnTheScreen();

    backend.state.tryOn = { isRendered: true, job: backend.state.tryOn.job };
    await press('Try on');
    expect(
      await screen.findByLabelText('Your avatar wearing Smart casual'),
    ).toBeOnTheScreen();
  });

  it('explains a refusal in plain words, with the button ready to try again', async () => {
    const backend = await renderOnAvatarTab();
    backend.fail(
      TRY_ON,
      fail(409, 'JOB_ALREADY_ACTIVE', 'A render is already running.'),
    );

    await press('Try on');

    expect(
      await screen.findByText(
        'This outfit is already being put on your avatar.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('JOB_ALREADY_ACTIVE')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Try on' })).toBeEnabled(),
    );
  });

  it('says plainly that try-on is not available, with no spinner and no way to ask again', async () => {
    const backend = await renderOnAvatarTab();
    backend.fail(
      TRY_ON,
      fail(503, 'TRY_ON_UNAVAILABLE', 'Try-on pictures are not available yet.'),
    );

    await press('Try on');

    expect(
      await screen.findByText('Try-on pictures are not available yet.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull();
    expect(screen.queryByText('Putting it on your avatar')).toBeNull();
    expect(screen.queryByText('Couldn’t try it on')).toBeNull();
    expect(screen.queryByText('TRY_ON_UNAVAILABLE')).toBeNull();
    expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(1);
  });

  it('says so when the connection fails', async () => {
    const backend = await renderOnAvatarTab();
    backend.fail(TRY_ON, 'network');

    await press('Try on');

    expect(await screen.findByText(/Can't reach Séréndeva/)).toBeOnTheScreen();
  });

  it('tells the person when the render is replaced while it was being made', async () => {
    const backend = await renderOnAvatarTab();
    await press('Try on');
    await screen.findByText('Putting it on your avatar');

    // The job finished, but the avatar changed, so there is no current render to show.
    backend.state.tryOn.job = { status: 'COMPLETED', error: null };
    await press('Check again');

    expect(
      await screen.findByText(
        'Your avatar or outfit changed while it was being made. Try again.',
      ),
    ).toBeOnTheScreen();
  });
  describe('a look built from the wardrobe', () => {
    async function pickLook(): Promise<void> {
      await press('Blue Oxford Shirt');
      await press('Indigo Slim Jeans');
    }

    it('is kept as an outfit only when the person saves it, then can be tried on', async () => {
      const backend = await renderOnAvatarTab(b => {
        b.state.tryOn.isRendered = true;
      });
      await pickLook();

      // Picking garments saves nothing.
      expect(backend.requests('POST', '/outfits')).toHaveLength(0);
      expect(screen.getByText('Tops · Blue Oxford Shirt')).toBeOnTheScreen();

      fireEvent.changeText(
        screen.getByLabelText('Name (optional)'),
        '  Dinner  ',
      );
      await press('Save look');

      expect(await screen.findByText('Dinner')).toBeOnTheScreen();
      expect(backend.requests('POST', '/outfits')).toHaveLength(1);
      expect(backend.requests('POST', '/outfits')[0]?.body).toEqual({
        garmentIds: ['gar_oxford', 'gar_jeans'],
        name: 'Dinner',
      });

      // Two Try on buttons: today's outfit and the saved look. The look's is the last.
      const tryOn = screen.getAllByRole('button', { name: 'Try on' });
      const last = tryOn.at(-1);
      if (!last) throw new Error('There is no Try on button');
      await fireEvent.press(last);

      expect(
        await screen.findByLabelText('Your avatar wearing Dinner'),
      ).toBeOnTheScreen();
      expect(backend.requests('POST', '/avatar/try-on')[0]?.body).toEqual({
        outfitId: 'out_new_1',
        output: 'PREVIEW',
      });
    });

    it('uses the kept outfit with the same garments instead of making a second', async () => {
      const backend = await renderOnAvatarTab(b => {
        b.state.suggestions.outfits = [
          ...b.state.suggestions.outfits,
          {
            ...(b.state.suggestions.outfits[0] as OutfitResponse),
            id: 'out_kept',
            name: 'Already kept',
            isSaved: true,
            items: ['gar_oxford', 'gar_jeans'].map(id => ({
              id: `item_${id}`,
              category: 'TOP' as const,
              catalogItemId: null,
              garment: {
                id,
                name: id,
                status: 'READY' as const,
                thumbnailUrl: null,
                processedImageUrl: null,
              },
            })),
          },
        ];
      });
      await pickLook();

      await press('Save look');

      expect(await screen.findByText('Already kept')).toBeOnTheScreen();
      expect(backend.requests('POST', '/outfits')).toHaveLength(0);
    });

    it('explains a refusal and lets the person save again', async () => {
      const backend = await renderOnAvatarTab();
      await pickLook();
      backend.fail(
        'POST /outfits',
        fail(409, 'GARMENT_NOT_READY', 'A garment is not ready.'),
      );

      await press('Save look');

      expect(
        await screen.findByText('One of those pieces is still being prepared.'),
      ).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Save look' })).toBeEnabled();
    });

    it('starts again when the garments change', async () => {
      await renderOnAvatarTab();
      await pickLook();
      await press('Save look');
      await screen.findByText('Your look');

      await press('Indigo Slim Jeans');

      expect(
        await screen.findByRole('button', { name: 'Save look' }),
      ).toBeOnTheScreen();
    });
  });
  describe('an outfit chosen on the Outfits tab', () => {
    async function chooseLinenOnOutfitsTab(
      prepare?: (backend: FakeBackend) => void,
    ): Promise<FakeBackend> {
      const backend = await renderSignedInApp({
        avatar: READY_AVATAR,
        prepare,
      });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      await screen.findByText('Linen weekend');
      // One Try on per outfit, best match first: the second is the linen one.
      const buttons = screen.getAllByRole('button', { name: 'Try on' });
      const linen = buttons[1];
      if (!linen) throw new Error('There is no second Try on button');
      await fireEvent.press(linen);
      await screen.findByRole('header', { name: 'Today’s outfit' });
      return backend;
    }

    it('opens that outfit on the Avatar tab, and puts it on the avatar', async () => {
      const backend = await chooseLinenOnOutfitsTab(b => {
        b.state.tryOn.isRendered = true;
      });

      expect(await screen.findByText('Linen weekend')).toBeOnTheScreen();
      // Today's best outfit is still there below it: the first Try on is the chosen outfit's.
      const [chosen] = screen.getAllByRole('button', { name: 'Try on' });
      if (!chosen) throw new Error('There is no Try on button');
      await fireEvent.press(chosen);

      expect(
        await screen.findByLabelText('Your avatar wearing Linen weekend'),
      ).toBeOnTheScreen();
      expect(backend.requests('POST', '/avatar/try-on')[0]?.body).toEqual({
        outfitId: 'out_linen',
        output: 'PREVIEW',
      });
    });

    it('can be closed', async () => {
      await chooseLinenOnOutfitsTab();
      await screen.findByText('Linen weekend');

      await press('Close');

      expect(screen.queryByText('Linen weekend')).toBeNull();
    });

    it('explains when the outfit cannot be opened, and tries again', async () => {
      const backend = await renderSignedInApp({ avatar: READY_AVATAR });
      await fireEvent.press(
        await screen.findByRole('tab', { name: 'Outfits' }),
      );
      await screen.findByText('Linen weekend');
      backend.fail('GET /outfits/out_linen', 'network');
      const buttons = screen.getAllByRole('button', { name: 'Try on' });
      const linen = buttons[1];
      if (!linen) throw new Error('There is no second Try on button');
      await fireEvent.press(linen);

      expect(
        await screen.findByText('Couldn’t open that outfit'),
      ).toBeOnTheScreen();
      await press('Try again');

      expect(await screen.findByText('Linen weekend')).toBeOnTheScreen();
    });
  });
});
