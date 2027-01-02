import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR } from '../../helpers/backend';
import { localFiles } from '../../helpers/files';

const SCENE =
  'https://r2.example.test/users/usr_1/outfits/out_smart/scene.glb?signature=one';
async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}
async function openScene(
  options: { readonly ready?: boolean; readonly url?: string | null } = {},
) {
  const backend = await renderSignedInApp({
    avatar: READY_AVATAR,
    prepare: b => {
      b.state.tryOn.isRendered = true;
      b.state.tryOn.scene = {
        isRendered: options.ready ?? true,
        url: options.url === undefined ? SCENE : options.url,
      };
    },
  });
  await fireEvent.press(await screen.findByRole('tab', { name: 'Avatar' }));
  await press('Try on');
  await screen.findByLabelText('Your avatar wearing Smart casual');
  await press('View in 3D');
  return backend;
}
afterEach(() => jest.restoreAllMocks());

it('keeps manual progress recovery available after returning to the preview during generation', async () => {
  const backend = await openScene({ ready: false });
  await screen.findByText('Preparing your 3D look');
  await press('Show preview');
  expect(
    screen.getByRole('button', { name: 'Check 3D progress' }),
  ).toBeOnTheScreen();
  backend.state.tryOn.scene = { isRendered: true, url: SCENE };
  backend.state.tryOn.job = { status: 'COMPLETED', error: null };
  await press('Check 3D progress');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'View in 3D' })).toBeEnabled(),
  );
  expect(
    screen.queryByLabelText('Smart casual in 3D. Drag sideways to turn it.'),
  ).toBeNull();
  await press('View in 3D');
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
});

it('requests BOTH on demand and opens the downloaded outfit scene with rotation controls', async () => {
  const backend = await openScene();
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
  expect(File.downloadFileAsync).toHaveBeenCalledWith(SCENE, expect.anything());
  expect(
    backend.requests('POST', '/avatar/try-on').map(request => request.body),
  ).toEqual([
    { outfitId: 'out_smart', output: 'PREVIEW' },
    { outfitId: 'out_smart', output: 'BOTH' },
  ]);
  await press('Rotate outfit left');
  await press('Rotate outfit right');
  await press('Show preview');
  expect(
    screen.queryByLabelText('Smart casual in 3D. Drag sideways to turn it.'),
  ).toBeNull();
  expect(
    screen.getByLabelText('Your avatar wearing Smart casual'),
  ).toBeOnTheScreen();
});

it('follows scene generation and keeps BOTH when reading back the completed render', async () => {
  const backend = await openScene({ ready: false });
  await screen.findByText('Preparing your 3D look');
  expect(screen.getByRole('button', { name: 'View in 3D' })).toBeDisabled();
  backend.state.tryOn.scene = { isRendered: true, url: SCENE };
  backend.state.tryOn.job = { status: 'COMPLETED', error: null };
  await press('Check 3D progress');
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
  expect(backend.requests('POST', '/avatar/try-on').at(-1)?.body).toEqual({
    outfitId: 'out_smart',
    output: 'BOTH',
  });
});

it('keeps the preview available when the worker supplies no scene', async () => {
  await openScene({ url: null });
  await screen.findByText('A 3D view isn’t available for this look.');
  expect(
    screen.getByLabelText('Your avatar wearing Smart casual'),
  ).toBeOnTheScreen();
});

it('offers a fresh scene request after a model download failure', async () => {
  jest
    .mocked(File.downloadFileAsync)
    .mockImplementationOnce(async (_url, target) => {
      localFiles().add(target.uri);
      // The avatar's own model must load normally before this scene failure.
      return new File(target.uri);
    })
    .mockRejectedValueOnce(new Error('Expired signature'));
  const backend = await openScene();
  await screen.findByText('Couldn’t load the 3D look.');
  const renewed = SCENE.replace('one', 'two');
  backend.state.tryOn.scene = { isRendered: true, url: renewed };
  await press('Retry 3D view');
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
  expect(File.downloadFileAsync).toHaveBeenLastCalledWith(
    renewed,
    expect.anything(),
  );
});

// Both meshes are body-shaped and private: the next person to sign in on this phone must find
// neither the avatar nor the outfit scene of the account that just ended (issue #26).
it('clears the downloaded avatar model and outfit scenes on sign-out', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const stored = (folder: string): string[] =>
    [...localFiles()].filter(uri => uri.includes(`/${folder}/`));
  await openScene();
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
  expect(stored('avatar-models')).not.toEqual([]);
  expect(stored('try-on-models')).not.toEqual([]);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await press('Sign out');
  const buttons = alert.mock.calls.at(-1)?.[2] as
    readonly AlertButton[] | undefined;
  const confirm = buttons?.find(
    button => button.style === 'destructive',
  )?.onPress;
  if (!confirm) throw new Error('No sign-out confirmation');
  await act(async () => confirm());
  await screen.findByText('Welcome back.');
  await waitFor(() => {
    expect(stored('avatar-models')).toEqual([]);
    expect(stored('try-on-models')).toEqual([]);
  });
});

it('recovers from a GPU/parse failure with a new local file even when the signed URL is unchanged', async () => {
  const NativeScene = jest.requireMock<
    typeof import('../../../src/core/capabilities/models/ModelScene')
  >('../../../src/core/capabilities/models/ModelScene');
  const RealScene = NativeScene.AvatarScene;
  let shouldFail = true;
  jest.spyOn(NativeScene, 'AvatarScene').mockImplementation(props => {
    if (shouldFail && props.modelUri.includes('try-on-models'))
      throw new Error('Cannot parse model');
    return <RealScene {...props} />;
  });
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await openScene();
  await screen.findByText('Couldn’t load the 3D look.');
  expect(screen.queryByLabelText('Loading 3D look')).toBeNull();
  shouldFail = false;
  await press('Retry 3D view');
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
  const models = jest
    .mocked(File.downloadFileAsync)
    .mock.calls.filter(([url]) => url === SCENE)
    .map(([, file]) => file.uri);
  expect(models).toHaveLength(2);
  expect(models[0]).not.toBe(models[1]);
});

it('explains a failed 3D job and lets the person request it again', async () => {
  const backend = await openScene({ ready: false });
  await screen.findByText('Preparing your 3D look');
  backend.state.tryOn.job = {
    status: 'FAILED',
    error: {
      code: 'RENDER_FAILED',
      message: 'The 3D render failed. Try again.',
    },
  };
  await press('Check 3D progress');
  await screen.findByText('The 3D render failed. Try again.');
  expect(
    screen.getByLabelText('Your avatar wearing Smart casual'),
  ).toBeOnTheScreen();
  backend.state.tryOn.scene = { isRendered: true, url: SCENE };
  await press('Retry 3D view');
  await screen.findByLabelText('Smart casual in 3D. Drag sideways to turn it.');
});

it('does not restore a private scene when its download finishes after sign-out', async () => {
  const download = jest.mocked(File.downloadFileAsync);
  const original = download.getMockImplementation();
  if (!original) throw new Error('No native download fake');
  let release: (() => void) | undefined;
  download.mockImplementation(async (url, target, options) => {
    if (url !== SCENE) return original(url, target, options);
    await new Promise<void>(resolve => {
      release = resolve;
    });
    localFiles().add(target.uri);
    return new File(target.uri);
  });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    await openScene();
    await screen.findByLabelText('Downloading 3D look');
    await waitFor(() => expect(release).toBeDefined());
    await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
    await press('Sign out');
    const buttons = alert.mock.calls.at(-1)?.[2] as
      readonly AlertButton[] | undefined;
    const confirm = buttons?.find(
      button => button.style === 'destructive',
    )?.onPress;
    if (!confirm) throw new Error('No sign-out confirmation');
    await act(async () => confirm());
    await screen.findByText('Welcome back.');
    if (!release) throw new Error('No download started');
    await act(async () => release?.());
    await waitFor(() =>
      expect(
        [...localFiles()].filter(uri => uri.includes('try-on-models')),
      ).toEqual([]),
    );
  } finally {
    release?.();
    download.mockImplementation(original);
  }
});
