import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi } from './api-mock';

const DASHBOARD_ROUTES = {
  '/wardrobe/stats': { data: { totalCount: 0, byCategory: {}, mostWorn: [] } },
  '/wardrobe/garments': { data: [] },
  '/avatar': { status: 404, code: 'AVATAR_NOT_FOUND' },
} as const;

test.describe('Sign in', () => {
  test('should have no accessibility violations', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('should sign in, keep the token and open the dashboard', async ({ page }) => {
    await mockApi(page, {
      '/auth/login': {
        data: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          user: { id: 'u1', email: 'vendor@example.com' },
        },
      },
      ...DASHBOARD_ROUTES,
    });
    await page.goto('/login');
    await page.getByLabel('Email').fill('vendor@example.com');
    await page.getByLabel('Password').fill('SecureP@ss123');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    // The token is held in memory only, never in storage script can read.
    expect(await page.evaluate(() => window.localStorage.getItem('accessToken'))).toBeNull();
  });

  test('should explain a rejected sign-in and stay on the page', async ({ page }) => {
    await mockApi(page, { '/auth/login': { status: 401, code: 'AUTH_INVALID_CREDENTIALS' } });
    await page.goto('/login');
    await page.getByLabel('Email').fill('vendor@example.com');
    await page.getByLabel('Password').fill('wrong');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(
      page.getByText("That email and password don't match. Check them and try again."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expectNoAxeViolations(page);
  });
});
