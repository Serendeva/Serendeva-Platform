import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi, type ApiCall, type MockRoutes } from './api-mock';

const WARDROBE = {
  '/wardrobe/stats': { data: { totalCount: 1, byCategory: { TOP: 1 }, mostWorn: [] } },
  '/wardrobe/garments': {
    data: [{ id: 'g1', name: 'Linen shirt', category: 'TOP', status: 'READY' }],
  },
  '/avatar': { data: { status: 'READY' } },
} as const;
const RENEWS = { data: { accessToken: 'renewed', refreshToken: 'rt' } } as const;
const NO_SESSION = { status: 401, code: 'AUTH_REFRESH_TOKEN_INVALID' } as const;

const refreshCalls = (calls: readonly ApiCall[]): number =>
  calls.filter(({ call }) => call === 'POST /auth/refresh').length;

// Opening /dashboard directly is a fresh page: no token in memory, only the refresh cookie.
test.describe('Dashboard', () => {
  test('should renew the session once through the cookie and show wardrobe data', async ({
    page,
  }) => {
    const calls = await mockApi(
      page,
      { ...WARDROBE, '/auth/refresh': RENEWS },
      { requireToken: 'renewed' },
    );
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Linen shirt')).toBeVisible();
    // Three requests start at once; rotating refresh tokens allow only one refresh.
    expect(refreshCalls(calls)).toBe(1);
    expect(await page.evaluate(() => Object.keys(window.localStorage))).not.toContain(
      'accessToken',
    );
    await expectNoAxeViolations(page);
  });

  test('should go to sign-in when there is no session to renew', async ({ page }) => {
    await mockApi(page, { ...WARDROBE, '/auth/refresh': NO_SESSION }, { requireToken: 'never' });
    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/login$/);
  });

  test('should say so when the API fails', async ({ page }) => {
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/wardrobe/stats': { status: 500, code: 'INTERNAL_ERROR' },
      '/wardrobe/garments': { status: 500, code: 'INTERNAL_ERROR' },
      '/avatar': { status: 500, code: 'INTERNAL_ERROR' },
    });
    await page.goto('/dashboard');

    // React Query retries a failed request 3 times (about 7 s of backoff) before showing the error.
    await expect(page.getByText(/Check that the API is running/)).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);
  });

  test('should sign out: revoke the cookie, forget the token and drop the cached data', async ({
    page,
  }) => {
    const routes: Record<string, MockRoutes[string]> = {
      ...WARDROBE,
      '/auth/refresh': RENEWS,
      '/auth/logout': { data: { success: true } },
    };
    const calls = await mockApi(page, routes, { requireToken: 'renewed' });
    await page.goto('/dashboard');
    await expect(page.getByText('Linen shirt')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(calls.map(({ call }) => call)).toContain('POST /auth/logout');

    // The server revoked the cookie. Opening the dashboard again finds nothing of the session to use.
    routes['/auth/refresh'] = NO_SESSION;
    const signedOutAt = calls.length;
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    const after = calls.slice(signedOutAt);
    expect(after.filter((entry) => entry.authorization === 'Bearer renewed')).toEqual([]);
    await expect(page.getByText('Linen shirt')).toHaveCount(0);
  });

  test('should stay signed in and say so when sign-out cannot reach the server', async ({
    page,
  }) => {
    await mockApi(
      page,
      {
        ...WARDROBE,
        '/auth/refresh': RENEWS,
        '/auth/logout': { status: 500, code: 'INTERNAL_ERROR' },
      },
      { requireToken: 'renewed' },
    );
    await page.goto('/dashboard');
    await expect(page.getByText('Linen shirt')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    // Radix also renders a hidden copy for screen readers: the visible toast is the list item.
    const toast = page.getByRole('listitem').filter({ hasText: /Could not sign out/ });
    await expect(toast).toBeVisible();
    await expect(toast.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeEnabled();
  });
});
