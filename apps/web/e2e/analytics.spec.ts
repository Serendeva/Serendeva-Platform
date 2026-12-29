import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, mockApi } from './api-mock';

// BL-143: one month of k = 20 aggregates from GET /vendors/me/analytics. A suppressed bucket is
// shown in words, never as a number.

const RENEWS = { data: { accessToken: 'renewed', refreshToken: 'rt' } } as const;
const SUPPRESSED = 'Not enough data to show';

const month = (period: string): Record<string, unknown> => ({
  period,
  totals: { suppressed: false, impressions: 15420, clicks: 892, clickThroughRate: 5.78 },
  topCategories: [
    { category: 'TOP', suppressed: false, impressions: 6200, clicks: 412 },
    { category: 'DRESS', suppressed: true },
  ],
  sizeDistribution: [
    { size: 'M', suppressed: false, share: 35 },
    { size: 'XXL', suppressed: true },
  ],
});

test.describe('Analytics', () => {
  test('should show the month in numbers, hide suppressed buckets and step back a month', async ({
    page,
  }) => {
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/vendors/me/analytics': { data: month('2026-12') },
    });
    const firstRead = page.waitForRequest(/\/vendors\/me\/analytics\?period=\d{4}-\d{2}$/);
    await page.goto('/analytics');
    const current = new URL((await firstRead).url()).searchParams.get('period') ?? '';

    await expect(page.getByRole('heading', { name: 'Analytics', level: 1 })).toBeVisible();
    await expect(page.getByText('15,420')).toBeVisible();
    await expect(page.getByText('5.78%')).toBeVisible();
    const dress = page.getByRole('row', { name: /Dress/ });
    await expect(dress).toContainText(SUPPRESSED);
    await expect(dress).not.toContainText(/\d/);
    await expect(page.getByRole('row', { name: /XXL/ })).toContainText(SUPPRESSED);
    await expectNoAxeViolations(page);

    const earlier = page.waitForRequest(/\/vendors\/me\/analytics\?period=/);
    await page.getByRole('link', { name: 'Previous month' }).click();
    const previous = new URL((await earlier).url()).searchParams.get('period') ?? '';
    expect(previous < current).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/analytics\\?period=${previous}$`));
    await expect(page.getByRole('link', { name: 'Next month' })).toBeVisible();
  });

  test('should have no accessibility violations in dark, with every bucket suppressed', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/vendors/me/analytics': {
        data: {
          period: '2026-12',
          totals: { suppressed: true },
          topCategories: [{ category: 'TOP', suppressed: true }],
          sizeDistribution: [{ size: 'M', suppressed: true }],
        },
      },
    });
    await page.goto('/analytics');

    // Three totals, two cells of the category row and one of the size row.
    await expect(page.getByText(SUPPRESSED)).toHaveCount(6);
    await expectNoAxeViolations(page);
  });

  test('should fit a 320 px screen without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await mockApi(page, {
      '/auth/refresh': RENEWS,
      '/vendors/me/analytics': { data: month('2026-12') },
    });
    await page.goto('/analytics');

    await expect(page.getByText('15,420')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
