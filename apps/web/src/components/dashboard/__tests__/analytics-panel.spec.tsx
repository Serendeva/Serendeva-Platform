// @vitest-environment jsdom
import { ApiClientError } from '@serendeva/api-client';
import type { VendorAnalyticsResponse } from '@serendeva/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANALYTICS_COPY } from '@/content/analytics';
import { SUPPRESSED_COPY } from '@/content/kit';
import { ANALYTICS_FIRST_PERIOD } from '@/lib/analytics-period';
import { AnalyticsPanel } from '../analytics-panel';

const { api } = vi.hoisted(() => ({ api: { vendors: { analytics: vi.fn() } } }));

// Only vendor analytics exists on this fake: any other call would throw.
vi.mock('@/lib/api', () => ({ api }));

const SUPPRESSED = SUPPRESSED_COPY;

const MONTH: VendorAnalyticsResponse = {
  period: '2026-11',
  totals: { suppressed: false, impressions: 15420, clicks: 892, clickThroughRate: 5.78 },
  topCategories: [
    { category: 'TOP', suppressed: false, impressions: 6200, clicks: 412 },
    { category: 'DRESS', suppressed: true },
  ],
  sizeDistribution: [
    { size: 'M', suppressed: false, share: 35 },
    { size: 'XXL', suppressed: true },
  ],
};

/** Renders the panel; the function it returns renders it again with other props, keeping the client. */
function renderPanel(element: ReactElement): (next: ReactElement) => void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { rerender } = render(
    <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>,
  );
  return (next) => rerender(<QueryClientProvider client={queryClient}>{next}</QueryClientProvider>);
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('AnalyticsPanel', () => {
  it('should read the month it is given and show the totals as the locale writes them', async () => {
    api.vendors.analytics.mockResolvedValue(MONTH);
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect(await screen.findByText('15,420')).toBeTruthy();
    expect(api.vendors.analytics).toHaveBeenCalledWith({ period: '2026-11' });
    expect(screen.getByText('892')).toBeTruthy();
    expect(screen.getByText('5.78%')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy();
  });

  it('should show a suppressed bucket in words and never a number', async () => {
    api.vendors.analytics.mockResolvedValue(MONTH);
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    // The tables are on screen, busy, while the month loads: wait for a row of the month itself.
    const categories = screen.getByRole('table', { name: ANALYTICS_COPY.categoriesCaption });
    const dress = (await within(categories).findByText('Dress')).closest('tr');
    expect(dress?.textContent).toContain(SUPPRESSED);
    expect(dress?.textContent).not.toMatch(/\d/);
    const top = within(categories).getByText('Top').closest('tr');
    expect(top?.textContent).toContain('6,200');

    const sizes = screen.getByRole('table', { name: ANALYTICS_COPY.sizesCaption });
    const xxl = within(sizes).getByText('XXL').closest('tr');
    expect(xxl?.textContent).toBe(`XXL${SUPPRESSED}`);
    expect(within(sizes).getByText('35%')).toBeTruthy();
  });

  it('should hide all three totals when they are suppressed', async () => {
    api.vendors.analytics.mockResolvedValue({ ...MONTH, totals: { suppressed: true } });
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    const totals = screen.getByRole('region', { name: ANALYTICS_COPY.totalsTitle });
    expect(await within(totals).findAllByText(SUPPRESSED)).toHaveLength(3);
    expect(totals.textContent).not.toMatch(/\d/);
  });

  it('should say a month with nothing to show is empty, naming the month', async () => {
    api.vendors.analytics.mockResolvedValue({
      period: '2026-11',
      totals: { suppressed: true },
      topCategories: [],
      sizeDistribution: [],
    });
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect(await screen.findByText(ANALYTICS_COPY.emptyTitle('November 2026'))).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('should say it is loading, with the tables busy', () => {
    api.vendors.analytics.mockReturnValue(new Promise(() => undefined));
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect(screen.getByRole('status').textContent).toBe(ANALYTICS_COPY.loading);
    for (const table of screen.getAllByRole('table')) {
      expect(table.getAttribute('aria-busy')).toBe('true');
    }
  });

  it('should tell a signed-in shopper that analytics are for vendors, with no retry', async () => {
    api.vendors.analytics.mockRejectedValue(new ApiClientError('FORBIDDEN', 'x', 403));
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect((await screen.findByRole('alert')).textContent).toContain(ANALYTICS_COPY.notAVendor);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('should say a vendor role with no vendor behind it has nothing to retry', async () => {
    api.vendors.analytics.mockRejectedValue(new ApiClientError('VENDOR_NOT_FOUND', 'x', 404));
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect((await screen.findByRole('alert')).textContent).toContain('No vendor account');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('should read the month again when asked after it could not be read', async () => {
    api.vendors.analytics
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(MONTH);
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    expect((await screen.findByRole('alert')).textContent).toContain("couldn't reach Séréndeva");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('15,420')).toBeTruthy();
    expect(api.vendors.analytics).toHaveBeenCalledTimes(2);
  });

  it('should link to the month before and after, and none after the current month', async () => {
    api.vendors.analytics.mockResolvedValue(MONTH);
    renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);

    const months = screen.getByRole('navigation', { name: ANALYTICS_COPY.monthsNav });
    expect(
      within(months).getByRole('link', { name: ANALYTICS_COPY.previousMonth }).getAttribute('href'),
    ).toBe('/analytics?period=2026-10');
    expect(
      within(months).getByRole('link', { name: ANALYTICS_COPY.nextMonth }).getAttribute('href'),
    ).toBe('/analytics');

    cleanup();
    renderPanel(<AnalyticsPanel period="2026-12" latestPeriod="2026-12" />);
    const latest = screen.getByRole('navigation', { name: ANALYTICS_COPY.monthsNav });
    expect(within(latest).queryByRole('link', { name: ANALYTICS_COPY.nextMonth })).toBeNull();
    expect(
      (within(latest).getByRole('button', { name: ANALYTICS_COPY.nextMonth }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('should offer no month before the first one analytics can hold', () => {
    api.vendors.analytics.mockResolvedValue(MONTH);
    renderPanel(<AnalyticsPanel period={ANALYTICS_FIRST_PERIOD} latestPeriod="2026-12" />);

    const months = screen.getByRole('navigation', { name: ANALYTICS_COPY.monthsNav });
    expect(within(months).queryByRole('link', { name: ANALYTICS_COPY.previousMonth })).toBeNull();
    expect(
      (
        within(months).getByRole('button', {
          name: ANALYTICS_COPY.previousMonth,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('should move focus to the new month, and leave it alone on the first render', () => {
    api.vendors.analytics.mockResolvedValue(MONTH);
    const rerender = renderPanel(<AnalyticsPanel period="2026-11" latestPeriod="2026-12" />);
    expect(document.activeElement).toBe(document.body);

    // The link that was pressed may be gone ("Next month" becomes a disabled button), so focus
    // goes to the month's heading instead of being lost.
    rerender(<AnalyticsPanel period="2026-12" latestPeriod="2026-12" />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'December 2026' }));
  });
});
