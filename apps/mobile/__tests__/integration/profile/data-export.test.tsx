import { Linking } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { DataExportStatusResponse } from '@serendeva/types';
import { queryKeys } from '@serendeva/api-client';
import { queryClient } from '../../../src/core/infrastructure/cache/queryClient';
import { renderSignedInApp } from '../../helpers/app';
import { fail } from '../../helpers/http';

const PATH = '/users/me/data-export';
const KEY = [...queryKeys.auth.me(), 'data-export'];
const READY: DataExportStatusResponse = {
  id: 'export_1',
  status: 'READY',
  requestedAt: new Date().toISOString(),
  readyAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
  downloadUrl: 'https://files.example.test/export.json?signature=old',
};
async function openExport(): Promise<void> {
  await fireEvent.press(await screen.findByRole('tab', { name: 'Profile' }));
  await fireEvent.press(
    await screen.findByRole('button', { name: 'Download my data' }),
  );
  await screen.findByRole('header', { name: 'Download my data' });
}
async function press(name: string): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('download my data', () => {
  it('checks without starting an export and explains the private file', async () => {
    const backend = await renderSignedInApp();
    await openExport();
    await screen.findByRole('button', { name: 'Request my data' });
    expect(
      screen.getByText(/This file contains private information/),
    ).toBeOnTheScreen();
    expect(backend.requests('POST', PATH)).toHaveLength(0);
  });

  it('announces loading and hides actions until the status is known', async () => {
    const backend = await renderSignedInApp();
    const release = backend.hold(`GET ${PATH}`);
    await openExport();
    expect(
      await screen.findByLabelText('Checking your export'),
    ).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Request my data' }),
    ).toBeNull();
    await act(async () => release());
    await screen.findByRole('button', { name: 'Request my data' });
  });

  it('requests once while held, then follows completion without requesting again', async () => {
    const backend = await renderSignedInApp();
    await openExport();
    await screen.findByRole('button', { name: 'Request my data' });
    const release = backend.hold(`POST ${PATH}`);
    await press('Request my data');
    await press('Request my data');
    expect(
      screen.getByRole('button', { name: 'Request my data' }),
    ).toBeDisabled();
    expect(backend.requests('POST', PATH)).toHaveLength(1);
    await act(async () => release());
    await screen.findByText('Preparing your data');
    backend.state.dataExport = READY;
    await press('Check again');
    await screen.findByRole('button', { name: 'Download file' });
    expect(backend.requests('POST', PATH)).toHaveLength(1);
  });

  it('recovers from a status network failure', async () => {
    await renderSignedInApp({ prepare: b => b.fail(`GET ${PATH}`, 'network') });
    await openExport();
    await screen.findByText(/Can't reach Séréndeva/);
    expect(
      screen.queryByRole('button', { name: 'Request my data' }),
    ).toBeNull();
    await press('Try again');
    await screen.findByRole('button', { name: 'Request my data' });
  });

  it.each(['FAILED', 'EXPIRED'] as const)(
    'allows a new request after %s',
    async status => {
      await renderSignedInApp({
        prepare: b => {
          b.state.dataExport = { ...READY, status, downloadUrl: null };
        },
      });
      await openExport();
      await press('Request my data');
      await screen.findByText('Preparing your data');
    },
  );

  it('reads the existing export after another phone already requested it', async () => {
    const backend = await renderSignedInApp();
    await openExport();
    await screen.findByRole('button', { name: 'Request my data' });
    backend.state.dataExport = {
      ...READY,
      status: 'PENDING',
      downloadUrl: null,
    };
    await press('Request my data');
    await screen.findByText(/Your data is already being prepared/);
    await screen.findByText('Preparing your data');
    expect(backend.requests('POST', PATH)).toHaveLength(1);
  });

  it('explains the request quota without losing the action', async () => {
    await renderSignedInApp({
      prepare: b => b.fail(`POST ${PATH}`, fail(429, 'RATE_LIMIT_EXCEEDED')),
    });
    await openExport();
    await press('Request my data');
    expect(
      await screen.findByText(/You have reached the request limit/),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Request my data' }),
    ).toBeEnabled();
  });

  it('opens a fresh signed URL, never the old cached one', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = READY;
      },
    });
    await openExport();
    await screen.findByRole('button', { name: 'Download file' });
    const fresh = 'https://files.example.test/export.json?signature=fresh';
    backend.state.dataExport = { ...READY, downloadUrl: fresh };
    await press('Download file');
    await waitFor(() => expect(open).toHaveBeenCalledWith(fresh));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('does not open an expired file even when the cache says ready', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = READY;
      },
    });
    await openExport();
    await screen.findByRole('button', { name: 'Download file' });
    backend.state.dataExport = {
      ...READY,
      status: 'EXPIRED',
      downloadUrl: null,
    };
    await press('Download file');
    await screen.findByText(/previous download has expired/);
    expect(open).not.toHaveBeenCalled();
  });

  it('handles the phone refusing to open the download', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('Cannot open'));
    await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = READY;
      },
    });
    await openExport();
    await press('Download file');
    expect(
      await screen.findByText(/Couldn’t open your download/),
    ).toBeOnTheScreen();
  });

  it('keeps a pending export on refresh failure and lets the person check again', async () => {
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = { ...READY, status: 'PENDING', downloadUrl: null };
      },
    });
    await openExport();
    await screen.findByText('Preparing your data');
    backend.fail(`GET ${PATH}`, 'network');
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
    });
    await screen.findByText(/Couldn’t refresh your export/);
    expect(screen.getByText('Preparing your data')).toBeOnTheScreen();
    backend.state.dataExport = READY;
    await press('Check again');
    await screen.findByRole('button', { name: 'Download file' });
  });
  it('polls a pending export until it is ready', async () => {
    jest.useFakeTimers();
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = { ...READY, status: 'PENDING', downloadUrl: null };
      },
    });
    await openExport();
    await screen.findByText('Preparing your data');
    backend.state.dataExport = READY;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    await screen.findByRole('button', { name: 'Download file' });
    expect(backend.requests('POST', PATH)).toHaveLength(0);
  });

  it('stops automatic checks after a few minutes but still supports a manual check', async () => {
    jest.useFakeTimers();
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = { ...READY, status: 'PENDING', downloadUrl: null };
      },
    });
    await openExport();
    await screen.findByText('Preparing your data');
    jest.setSystemTime(Date.now() + 3 * 60000);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    const reads = backend.requests('GET', PATH).length;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60000);
    });
    expect(backend.requests('GET', PATH)).toHaveLength(reads);
    backend.state.dataExport = READY;
    await press('Check again');
    await screen.findByRole('button', { name: 'Download file' });
  });

  it('stops polling when the person leaves the screen', async () => {
    jest.useFakeTimers();
    const backend = await renderSignedInApp({
      prepare: b => {
        b.state.dataExport = { ...READY, status: 'PENDING', downloadUrl: null };
      },
    });
    await openExport();
    await screen.findByText('Preparing your data');
    await press('Back');
    await screen.findByRole('header', { name: 'Profile' });
    const reads = backend.requests('GET', PATH).length;
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10000);
    });
    expect(backend.requests('GET', PATH)).toHaveLength(reads);
  });
});
