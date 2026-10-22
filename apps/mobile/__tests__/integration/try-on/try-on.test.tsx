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
    // Only the preview picture is asked for: there is no 3D viewer for the scene yet.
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
});
