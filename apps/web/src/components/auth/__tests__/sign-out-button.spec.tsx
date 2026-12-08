// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { SignOutButton } from '../sign-out-button';

const { endSession, logout, replace } = vi.hoisted(() => ({
  endSession: vi.fn(),
  logout: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  api: { auth: { logout } },
  session: { endSession },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

function renderButton(queryClient: QueryClient): void {
  const tree: ReactElement = (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SignOutButton />
      </ToastProvider>
    </QueryClientProvider>
  );
  render(tree);
}

afterEach(cleanup);

describe('SignOutButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should end the session through logout, drop the cached data and go to sign-in', async () => {
    endSession.mockImplementation(async (run: () => Promise<unknown>) => {
      await run();
    });
    const queryClient = new QueryClient();
    queryClient.setQueryData(['wardrobe', 'stats'], { totalCount: 3 });
    renderButton(queryClient);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));

    expect(endSession).toHaveBeenCalledOnce();
    expect(logout).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(['wardrobe', 'stats'])).toBeUndefined();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('should keep the session, the data and the page when sign-out fails, and say so', async () => {
    endSession.mockRejectedValue(new TypeError('fetch failed'));
    const queryClient = new QueryClient();
    queryClient.setQueryData(['wardrobe', 'stats'], { totalCount: 3 });
    renderButton(queryClient);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(queryClient.getQueryData(['wardrobe', 'stats'])).toEqual({ totalCount: 3 });
    expect(replace).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Sign out' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
