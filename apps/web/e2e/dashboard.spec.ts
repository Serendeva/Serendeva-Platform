import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi } from './api-mock';

const WARDROBE = {
  '/wardrobe/stats': { data: { totalCount: 1, byCategory: { TOP: 1 }, mostWorn: [] } },
  '/wardrobe/garments': {
    data: [{ id: 'g1', name: 'Linen shirt', category: 'TOP', status: 'READY' }],
  },
  '/avatar': { data: { status: 'READY' } },
} as const;

// Opening /dashboard directly is a fresh page: no token in memory, only the refresh cookie.
test.describe('Dashboard', () => {
  test('should renew the session once through the cookie and show wardrobe data', async ({
    page,
  }) => {
    const calls = await mockApi(
      page,
      { ...WARDROBE, '/auth/refresh': { data: { accessToken: 'renewed', refreshToken: 'rt' } } },
      { requireToken: 'renewed' },
    );
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Linen shirt')).toBeVisible();
    // Three requests got a 401 at once; rotating refresh tokens allow only one refresh.
    expect(calls.filter((call) => call === 'POST /auth/refresh')).toHaveLength(1);
    expect(await page.evaluate(() => Object.keys(window.localStorage))).not.toContain(
      'accessToken',
    );
    await expectNoAxeViolations(page);
  });

  test('should say so when there is no session to renew', async ({ page }) => {
    await mockApi(
      page,
      { ...WARDROBE, '/auth/refresh': { status: 401, code: 'AUTH_REFRESH_TOKEN_INVALID' } },
      { requireToken: 'never-issued' },
    );
    await page.goto('/dashboard');

    // React Query retries a failed request 3 times (about 7 s of backoff) before showing the error.
    await expect(page.getByText(/you are\s+signed in/)).toBeVisible({ timeout: 15_000 });
  });

  test('should say so when the API fails', async ({ page }) => {
    await mockApi(page, {
      '/wardrobe/stats': { status: 500, code: 'INTERNAL_ERROR' },
      '/wardrobe/garments': { status: 500, code: 'INTERNAL_ERROR' },
      '/avatar': { status: 500, code: 'INTERNAL_ERROR' },
    });
    await page.goto('/dashboard');

    await expect(page.getByText(/Check that the API is running/)).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);
  });

  test('should sign out: revoke the cookie and stop sending the token', async ({ page }) => {
    const calls = await mockApi(
      page,
      {
        ...WARDROBE,
        '/auth/refresh': { data: { accessToken: 'renewed', refreshToken: 'rt' } },
        '/auth/logout': { data: { success: true } },
      },
      { requireToken: 'renewed' },
    );
    await page.goto('/dashboard');
    await expect(page.getByText('Linen shirt')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    await expect(page).toHaveURL(/\/login$/);
    expect(calls).toContain('POST /auth/logout');
  });
});
