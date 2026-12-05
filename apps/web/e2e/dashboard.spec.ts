import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi } from './api-mock';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('accessToken', 'access-token'));
});

test.describe('Dashboard', () => {
  test('should show wardrobe data and have no accessibility violations', async ({ page }) => {
    await mockApi(page, {
      '/wardrobe/stats': { data: { totalCount: 1, byCategory: { TOP: 1 }, mostWorn: [] } },
      '/wardrobe/garments': {
        data: [{ id: 'g1', name: 'Linen shirt', category: 'TOP', status: 'READY' }],
      },
      '/avatar': { data: { status: 'READY' } },
    });
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Linen shirt')).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('should say so when the API fails', async ({ page }) => {
    await mockApi(page, {
      '/wardrobe/stats': { status: 500, code: 'INTERNAL_ERROR' },
      '/wardrobe/garments': { status: 500, code: 'INTERNAL_ERROR' },
      '/avatar': { status: 500, code: 'INTERNAL_ERROR' },
    });
    await page.goto('/dashboard');

    // React Query retries a failed request 3 times (about 7 s of backoff) before showing the error.
    await expect(page.getByText(/Check that the API is running/)).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);
  });
});
