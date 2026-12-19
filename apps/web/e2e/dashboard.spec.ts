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

  // That the token and the cached data are dropped is checked in sign-out-button.spec.tsx: a page
  // load resets both anyway, so a browser test cannot see them.
  test('should sign out: revoke the cookie and leave nothing to sign back in with', async ({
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
  test('should let only one tab use the refresh cookie at a time', async ({ context }) => {
    let refreshes = 0;
    let inFlight = 0;
    let mostAtOnce = 0;
    await context.route(/\/api\/v1\//, async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1/, '');
      if (path === '/auth/refresh') {
        refreshes += 1;
        inFlight += 1;
        mostAtOnce = Math.max(mostAtOnce, inFlight);
        // A slow API: long enough for the second tab to try while the first is refreshing.
        await new Promise((resolve) => setTimeout(resolve, 300));
        inFlight -= 1;
        await route.fulfill({
          json: { success: true, data: { accessToken: `tab-${refreshes}`, refreshToken: 'rt' } },
        });
        return;
      }
      const mock = (WARDROBE as Readonly<Record<string, { readonly data: unknown }>>)[path];
      if (!mock) throw new Error(`Unmocked API call: ${path}`);
      await route.fulfill({ json: { success: true, data: mock.data } });
    });
    const [first, second] = [await context.newPage(), await context.newPage()];

    await Promise.all([first.goto('/dashboard'), second.goto('/dashboard')]);

    await expect(first.getByText('Linen shirt')).toBeVisible();
    await expect(second.getByText('Linen shirt')).toBeVisible();
    // Each tab renewed once, one after the other: no rotated refresh token was sent twice.
    expect(refreshes).toBe(2);
    expect(mostAtOnce).toBe(1);
  });
});
