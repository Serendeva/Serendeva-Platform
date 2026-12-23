// @vitest-environment jsdom
import { ApiClientError } from '@serendeva/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { ApiKeysPanel } from '../api-keys-panel';

const NEW_KEY = 'srd_TestOnlyKeyValue0123456789abcdefghijklmnopq';
const CREATED_AT = '2026-12-22T10:00:00.000Z';

const { usersMe, vendorsMe, createApiKey, revokeApiKey } = vi.hoisted(() => ({
  usersMe: vi.fn(),
  vendorsMe: vi.fn(),
  createApiKey: vi.fn(),
  revokeApiKey: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  api: {
    users: { me: usersMe },
    vendors: { me: vendorsMe, createApiKey, revokeApiKey },
  },
}));

const vendor = (apiKeyCreatedAt: string | null): Record<string, unknown> => ({
  id: 'v1',
  name: 'Atelier Nine',
  slug: 'atelier-nine',
  logoUrl: null,
  websiteUrl: null,
  contactEmail: 'hello@atelier.test',
  isVerified: false,
  isActive: true,
  apiKeyCreatedAt,
});

function renderPanel(): QueryClient {
  // No retries: an error should show at once in a test.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree: ReactElement = (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ApiKeysPanel />
      </ToastProvider>
    </QueryClientProvider>
  );
  render(tree);
  return queryClient;
}

/** Everything React Query holds, queries and mutations, as one string. */
function cachedText(queryClient: QueryClient): string {
  return JSON.stringify([
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data),
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state.data),
  ]);
}

afterEach(cleanup);

describe('ApiKeysPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usersMe.mockResolvedValue({ id: 'u1', role: 'VENDOR_ADMIN' });
  });

  it('should show the new key once, then keep no copy on screen or in the cache', async () => {
    vendorsMe.mockResolvedValueOnce(vendor(null)).mockResolvedValue(vendor(CREATED_AT));
    createApiKey.mockResolvedValue({ apiKey: NEW_KEY, createdAt: CREATED_AT });
    const queryClient = renderPanel();
    const user = userEvent.setup();

    expect(await screen.findByText(/No key yet/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Generate a key' }));
    const confirm = screen.getByRole('dialog', { name: 'Generate an API key?' });
    await user.click(within(confirm).getByRole('button', { name: 'Generate key' }));

    const reveal = await screen.findByRole('dialog', { name: 'Your new API key' });
    expect((within(reveal).getByLabelText('API key') as HTMLInputElement).value).toBe(NEW_KEY);
    expect(within(reveal).getByText(/won't be able to see it again/)).toBeTruthy();
    expect(createApiKey).toHaveBeenCalledOnce();

    await user.click(within(reveal).getByRole('button', { name: 'Done' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.textContent).not.toContain(NEW_KEY);
    await waitFor(() => expect(cachedText(queryClient)).not.toContain(NEW_KEY));
    // The profile was fetched again and now shows when the key was made.
    expect(await screen.findByText(/22 December 2026/)).toBeTruthy();
  });

  it('should stay open while the key is being made, so the key is never lost', async () => {
    vendorsMe.mockResolvedValue(vendor(CREATED_AT));
    let finish: (value: unknown) => void = () => undefined;
    createApiKey.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderPanel();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Generate a new key' }));
    await user.click(screen.getByRole('button', { name: 'Replace key' }));
    // Escape while the request runs: the old key may already be dead, so the new one must show.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeTruthy();

    finish({ apiKey: NEW_KEY, createdAt: CREATED_AT });
    const reveal = await screen.findByRole('dialog', { name: 'Your new API key' });
    expect((within(reveal).getByLabelText('API key') as HTMLInputElement).value).toBe(NEW_KEY);
  });

  it('should keep the new key on screen when the profile cannot be read again', async () => {
    vendorsMe
      .mockResolvedValueOnce(vendor(null))
      .mockRejectedValue(new ApiClientError('INTERNAL_ERROR', 'INTERNAL_ERROR', 500));
    createApiKey.mockResolvedValue({ apiKey: NEW_KEY, createdAt: CREATED_AT });
    renderPanel();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Generate a key' }));
    await user.click(screen.getByRole('button', { name: 'Generate key' }));

    const reveal = await screen.findByRole('dialog', { name: 'Your new API key' });
    await waitFor(() => expect(vendorsMe).toHaveBeenCalledTimes(2));
    expect((within(reveal).getByLabelText('API key') as HTMLInputElement).value).toBe(NEW_KEY);
  });

  it('should copy the key and say so inside the dialog', async () => {
    vendorsMe.mockResolvedValue(vendor(null));
    createApiKey.mockResolvedValue({ apiKey: NEW_KEY, createdAt: CREATED_AT });
    renderPanel();
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);

    await user.click(await screen.findByRole('button', { name: 'Generate a key' }));
    await user.click(screen.getByRole('button', { name: 'Generate key' }));
    await user.click(await screen.findByRole('button', { name: 'Copy key' }));

    expect(writeText).toHaveBeenCalledWith(NEW_KEY);
    expect((await screen.findByRole('status')).textContent).toBe('Copied.');
  });

  it('should warn that the current key stops working before replacing it', async () => {
    vendorsMe.mockResolvedValue(vendor(CREATED_AT));
    renderPanel();
    const user = userEvent.setup();

    expect(await screen.findByText(/22 December 2026/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Generate a new key' }));

    const dialog = screen.getByRole('dialog', { name: 'Replace the API key?' });
    expect(within(dialog).getByText(/current key stops working at once/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(createApiKey).not.toHaveBeenCalled();
  });

  it('should revoke the key after a confirm and say so', async () => {
    vendorsMe.mockResolvedValueOnce(vendor(CREATED_AT)).mockResolvedValue(vendor(null));
    revokeApiKey.mockResolvedValue(undefined);
    renderPanel();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Revoke key' }));
    const dialog = screen.getByRole('dialog', { name: 'Revoke the API key?' });
    await user.click(within(dialog).getByRole('button', { name: 'Revoke key' }));

    expect(revokeApiKey).toHaveBeenCalledOnce();
    expect(await screen.findByText('API key revoked')).toBeTruthy();
    expect(await screen.findByText(/No key yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Revoke key' })).toBeNull();
  });

  it('should let a vendor member see the key status but not change it', async () => {
    usersMe.mockResolvedValue({ id: 'u2', role: 'VENDOR_MEMBER' });
    vendorsMe.mockResolvedValue(vendor(CREATED_AT));
    renderPanel();

    expect(await screen.findByText(/Only a vendor admin can create or revoke/)).toBeTruthy();
    expect(screen.getByText(/22 December 2026/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Generate/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Revoke key' })).toBeNull();
  });

  it.each([
    // The throttler's own code (all-exceptions.filter.ts).
    ['RATE_LIMITED', 429, /Too many attempts/],
    ['VENDOR_INACTIVE', 403, /vendor account is deactivated/],
  ])('should explain a %s refusal in the dialog', async (code, status, message) => {
    vendorsMe.mockResolvedValue(vendor(null));
    createApiKey.mockRejectedValue(new ApiClientError(code, code, status));
    renderPanel();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Generate a key' }));
    await user.click(screen.getByRole('button', { name: 'Generate key' }));

    const dialog = screen.getByRole('dialog');
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(message);
    expect(dialog.textContent).not.toContain(code);
  });

  it('should say it is loading while the key status is read', async () => {
    vendorsMe.mockReturnValue(new Promise(() => undefined));
    renderPanel();

    expect((await screen.findByRole('status')).textContent).toBe('Loading the API key');
  });

  it('should tell an account that is not a vendor that the page is for vendors', async () => {
    vendorsMe.mockRejectedValue(new ApiClientError('FORBIDDEN', 'FORBIDDEN', 403));
    renderPanel();

    expect((await screen.findByRole('alert')).textContent).toMatch(/for vendor accounts/);
  });
});
