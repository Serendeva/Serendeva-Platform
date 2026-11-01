import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR, type FakeBackend } from '../../helpers/backend';
import { fail } from '../../helpers/http';
import { serverEmits } from '../../helpers/socket';

async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}
async function tab(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name }));
}
function savedOnly(backend: FakeBackend, id: string): void {
  backend.state.suggestions.outfits = backend.state.suggestions.outfits.map(
    outfit => ({ ...outfit, isSaved: outfit.id === id }),
  );
}
async function deleteSaved(alert: jest.SpyInstance): Promise<void> {
  await tab('Outfits');
  await press('Saved outfits');
  await press('Delete');
  const buttons = alert.mock.calls.at(-1)?.[2] as
    readonly AlertButton[] | undefined;
  const remove = buttons?.find(
    button => button.style === 'destructive',
  )?.onPress;
  if (!remove) throw new Error('No confirmed delete action');
  await act(async () => remove());
  await screen.findByText('Nothing saved yet');
}
async function avatarChanged(): Promise<void> {
  await serverEmits('job:completed', {
    jobId: 'avatar_changed',
    type: 'avatar:generate',
    entityId: 'av_1',
    result: {},
  });
}
async function openRenderedAvatar(): Promise<FakeBackend> {
  const backend = await renderSignedInApp({
    avatar: READY_AVATAR,
    prepare: b => {
      b.state.tryOn.isRendered = true;
    },
  });
  await tab('Avatar');
  await screen.findByText('Smart casual');
  await press('Try on');
  await screen.findByLabelText('Your avatar wearing Smart casual');
  return backend;
}
afterEach(() => jest.restoreAllMocks());

// Cross-feature journeys through the real App and HTTP fake, not device or real-worker E2E.
describe('week 11 cross-screen integration', () => {
  it('removes a deleted outfit from the calendar without restarting the app', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation(() => undefined);
    await renderSignedInApp({ prepare: b => savedOnly(b, 'out_smart') });
    await tab('Calendar');
    await screen.findByLabelText('Planned outfit: Smart casual');
    await deleteSaved(alert);
    await tab('Calendar');
    await screen.findByText('No outfit planned yet');
    expect(screen.queryByLabelText('Planned outfit: Smart casual')).toBeNull();
  });

  it('stops offering a selected outfit after it is deleted on the Outfits tab', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation(() => undefined);
    await renderSignedInApp({
      avatar: READY_AVATAR,
      prepare: b => savedOnly(b, 'out_linen'),
    });
    await tab('Outfits');
    await screen.findByText('Linen weekend');
    const linen = screen.getAllByRole('button', { name: 'Try on' })[1];
    if (!linen) throw new Error('No second outfit');
    await fireEvent.press(linen);
    await screen.findByText('Linen weekend');
    await deleteSaved(alert);
    await tab('Avatar');
    await screen.findByText('This outfit is no longer available');
    expect(screen.queryByText('Linen weekend')).toBeNull();
    await press('Choose another outfit');
    expect(screen.queryByText('This outfit is no longer available')).toBeNull();
  });

  it('discards an old preview when a newer avatar arrives while another tab is open', async () => {
    const backend = await openRenderedAvatar();
    await tab('Profile');
    await screen.findByText('Ada Lovelace');
    backend.state.avatar = {
      ...READY_AVATAR,
      processedAt: '2026-10-25T12:00:00.000Z',
    };
    await avatarChanged();
    await tab('Avatar');
    await waitFor(() =>
      expect(
        screen.queryByLabelText('Your avatar wearing Smart casual'),
      ).toBeNull(),
    );
    expect(screen.getByRole('button', { name: 'Try on' })).toBeEnabled();
    await press('Try on');
    await screen.findByLabelText('Your avatar wearing Smart casual');
    expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(2);
  });

  it('blocks try-on during avatar regeneration and resumes once the new avatar is ready', async () => {
    const backend = await openRenderedAvatar();
    backend.state.avatar = { ...READY_AVATAR, status: 'GENERATING' };
    await avatarChanged();
    await screen.findByText('Your avatar is being updated');
    expect(
      screen.queryByLabelText('Your avatar wearing Smart casual'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull();
    backend.state.avatar = {
      ...READY_AVATAR,
      processedAt: '2026-10-25T13:00:00.000Z',
    };
    await avatarChanged();
    await screen.findByRole('button', { name: 'Try on' });
    expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(1);
  });

  it('keeps a preview across a signed-URL renewal of the same avatar revision', async () => {
    const backend = await openRenderedAvatar();
    backend.state.avatar = {
      ...READY_AVATAR,
      meshUrl: 'https://models.example.test/av_1.glb?signature=renewed',
    };
    await avatarChanged();
    await screen.findByText('Your avatar is ready');
    expect(
      screen.getByLabelText('Your avatar wearing Smart casual'),
    ).toBeOnTheScreen();
    expect(backend.requests('POST', '/avatar/try-on')).toHaveLength(1);
  });

  it('connects building a look, previewing it, saved outfits, profile editing and calendar creation', async () => {
    const backend = await renderSignedInApp({
      avatar: READY_AVATAR,
      prepare: b => {
        b.state.tryOn.isRendered = true;
      },
    });
    await tab('Avatar');
    await screen.findByText('Smart casual');
    await press('Blue Oxford Shirt');
    await press('Indigo Slim Jeans');
    await fireEvent.changeText(
      await screen.findByLabelText('Name (optional)'),
      'Dinner look',
    );
    await press('Save look');
    await screen.findByText('Dinner look');
    const look = screen.getAllByRole('button', { name: 'Try on' }).at(-1);
    if (!look) throw new Error('No saved-look preview action');
    await fireEvent.press(look);
    await screen.findByLabelText('Your avatar wearing Dinner look');
    await tab('Outfits');
    await press('Saved outfits');
    await screen.findByText('Dinner look');
    await tab('Profile');
    await press('Edit profile, Ada Lovelace');
    await fireEvent.changeText(
      await screen.findByLabelText('First name'),
      'Malan',
    );
    await press('Save');
    await screen.findByText('Malan Lovelace');
    await tab('Calendar');
    await press('Add event');
    await fireEvent.changeText(
      await screen.findByLabelText('Title'),
      'Dinner plans',
    );
    await press('Save event');
    await screen.findByText('Dinner plans');
    await tab('Avatar');
    await screen.findByLabelText('Your avatar wearing Dinner look');
    expect(backend.requests('POST', '/outfits')).toHaveLength(1);
    expect(backend.requests('POST', '/calendar/events')).toHaveLength(1);
  });
  it('does not retain a built look as usable after deleting its saved outfit', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation(() => undefined);
    await renderSignedInApp({ avatar: READY_AVATAR });
    await tab('Avatar');
    await press('Blue Oxford Shirt');
    await press('Indigo Slim Jeans');
    await fireEvent.changeText(
      await screen.findByLabelText('Name (optional)'),
      'Dinner look',
    );
    await press('Save look');
    await screen.findByText('Dinner look');
    await deleteSaved(alert);
    await tab('Avatar');
    await screen.findByText('This outfit is no longer available');
    await press('Choose another outfit');
    expect(await screen.findByDisplayValue('Dinner look')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save look' })).toBeEnabled();
  });
  it('keeps the calendar plan when deleting the outfit fails', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation(() => undefined);
    await renderSignedInApp({
      prepare: b => {
        savedOnly(b, 'out_smart');
        b.fail('DELETE /outfits/out_smart', 'network');
      },
    });
    await tab('Calendar');
    await screen.findByLabelText('Planned outfit: Smart casual');
    await tab('Outfits');
    await press('Saved outfits');
    await press('Delete');
    const buttons = alert.mock.calls.at(-1)?.[2] as
      readonly AlertButton[] | undefined;
    await act(async () =>
      buttons?.find(button => button.style === 'destructive')?.onPress?.(),
    );
    await screen.findByText(/Can't reach Séréndeva/);
    await tab('Calendar');
    expect(
      await screen.findByLabelText('Planned outfit: Smart casual'),
    ).toBeOnTheScreen();
  });

  it('handles a selected outfit disappearing on another device after a live refresh', async () => {
    const backend = await renderSignedInApp({ avatar: READY_AVATAR });
    await tab('Outfits');
    await screen.findByText('Linen weekend');
    const linen = screen.getAllByRole('button', { name: 'Try on' })[1];
    if (!linen) throw new Error('No second outfit');
    await fireEvent.press(linen);
    await screen.findByText('Linen weekend');
    backend.fail('GET /outfits/out_linen', fail(404, 'OUTFIT_NOT_FOUND'));
    await serverEmits('outfit:suggested', {
      outfitIds: [],
      requestType: 'DAILY',
    });
    await screen.findByText('This outfit is no longer available');
    expect(screen.queryByText('Linen weekend')).toBeNull();
  });
});
