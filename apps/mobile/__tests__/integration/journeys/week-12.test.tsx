import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { renderSignedInApp } from '../../helpers/app';
import { READY_AVATAR } from '../../helpers/backend';
import { localFiles } from '../../helpers/files';
import { acceptConnection, dropConnection } from '../../helpers/socket';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import type { JobResponse } from '@serendeva/types';
import { realtime } from '../../../src/core/infrastructure/realtime/realtimeClient';

afterEach(() => jest.restoreAllMocks());

it('reconciles if the socket connected before the screen subscribed', async () => {
  jest.spyOn(realtime, 'isConnected').mockReturnValue(true);
  const backend = await renderSignedInApp();
  await waitFor(() => expect(backend.requests('GET', '/jobs')).toHaveLength(1));
});

it('removes private avatar files on sign-out through the app', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await renderSignedInApp({ avatar: READY_AVATAR });
  await fireEvent.press(await screen.findByRole('tab', { name: 'Avatar' }));
  await screen.findByLabelText(/^3D scene:/);
  expect([...localFiles()].some(uri => uri.includes('avatar-models'))).toBe(
    true,
  );
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Sign out' }),
  );
  const buttons = alert.mock.calls.at(-1)?.[2] as
    readonly AlertButton[] | undefined;
  const confirm = buttons?.find(
    button => button.style === 'destructive',
  )?.onPress;
  if (!confirm) throw new Error('Sign-out confirmation missing');
  await act(async () => confirm());
  await screen.findByText('Welcome back.');
  expect(
    [...localFiles()].filter(uri => uri.includes('avatar-models')),
  ).toEqual([]);
});

it('reconciles active jobs on every accepted connection', async () => {
  const backend = await renderSignedInApp();
  await acceptConnection();
  await waitFor(() => expect(backend.requests('GET', '/jobs')).toHaveLength(1));
  expect(backend.requests('GET', '/jobs')[0]?.query.get('status')).toBe(
    'active',
  );
  await waitFor(() =>
    expect(queryClient.getQueryData(['jobs', 'active'])).toEqual([]),
  );
  await dropConnection();
  await acceptConnection();
  await waitFor(() => expect(backend.requests('GET', '/jobs')).toHaveLength(2));
});

it('still refreshes missed resource changes when active-job reconciliation fails', async () => {
  const backend = await renderSignedInApp();
  await screen.findByText('14 pieces');
  backend.fail('GET /jobs', 'network');
  const before = backend.requests('GET', '/wardrobe/garments').length;
  await acceptConnection();
  await waitFor(() => expect(backend.requests('GET', '/jobs')).toHaveLength(1));
  await waitFor(() =>
    expect(
      backend.requests('GET', '/wardrobe/garments').length,
    ).toBeGreaterThan(before),
  );
});

it('reads every page of active jobs within the API page-size limit', async () => {
  const backend = await renderSignedInApp({
    prepare: backend => {
      backend.state.activeJobs = Array.from(
        { length: 101 },
        (_, index): JobResponse => ({
          id: `job_${index}`,
          type: 'garment:process',
          status: 'PROCESSING',
          progress: 0,
          entityId: null,
          entityType: null,
          result: null,
          error: null,
          queuedAt: '2026-10-25T00:00:00.000Z',
          startedAt: null,
          completedAt: null,
        }),
      );
    },
  });
  await acceptConnection();
  await waitFor(() =>
    expect(queryClient.getQueryData(['jobs', 'active'])).toHaveLength(101),
  );
  expect(
    backend.requests('GET', '/jobs').map(request => request.query.get('page')),
  ).toEqual(['1', '2']);
  expect(backend.requests('GET', '/jobs')[0]?.query.get('pageSize')).toBe(
    '100',
  );
});

it('does not repopulate the active-job cache after the signed-in app unmounts', async () => {
  const backend = await renderSignedInApp();
  const release = backend.hold('GET /jobs');
  await acceptConnection();
  await waitFor(() => expect(backend.requests('GET', '/jobs')).toHaveLength(1));
  await screen.unmount();
  queryClient.clear();
  await act(async () => release());
  expect(queryClient.getQueryData(['jobs', 'active'])).toBeUndefined();
});
