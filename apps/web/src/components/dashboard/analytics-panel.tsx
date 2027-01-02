'use client';

import { ApiClientError, useVendorAnalytics } from '@serendeva/api-client';
import type { ReactElement } from 'react';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { PrivacyNote } from '@/components/ui/privacy-note';
import { ANALYTICS_COPY } from '@/content/analytics';
import { api } from '@/lib/api';
import { periodLabel } from '@/lib/analytics-period';
import { errorMessageFor } from '@/lib/error-messages';
import styles from '@/styles/analytics.module.css';
import { AnalyticsCategories } from './analytics-categories';
import { AnalyticsMonthNav } from './analytics-month-nav';
import { AnalyticsSizes } from './analytics-sizes';
import { AnalyticsTotals } from './analytics-totals';

const MONTH_HEADING_ID = 'analytics-month';

interface AnalyticsPanelProps {
  /** The month to show, `YYYY-MM` (UTC). */
  readonly period: string;
  /** The current month; the page never steps past it. */
  readonly latestPeriod: string;
}

/** Answers a retry cannot change: not a vendor account, or a vendor role with no vendor behind it. */
const FINAL_CODES: ReadonlySet<string> = new Set(['FORBIDDEN', 'VENDOR_NOT_FOUND']);

function isFinal(error: unknown): boolean {
  return error instanceof ApiClientError && FINAL_CODES.has(error.code);
}

function isForbidden(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === 'FORBIDDEN';
}

/**
 * One month of the vendor's k = 20 aggregates (BL-143), from `GET /vendors/me/analytics`. A bucket
 * the API withholds shows words, never a number (DESIGN_SYSTEM.md §5.3); every figure is a table.
 */
export function AnalyticsPanel({ period, latestPeriod }: AnalyticsPanelProps): ReactElement {
  const analytics = useVendorAnalytics(api, period);
  const data = analytics.data;
  const isEmpty =
    data !== undefined &&
    data.totals.suppressed &&
    data.topCategories.length === 0 &&
    data.sizeDistribution.length === 0;

  function handleRetry(): void {
    void analytics.refetch();
  }

  function content(): ReactElement {
    if (analytics.isError && !data) {
      return (
        <ErrorState
          message={
            isForbidden(analytics.error)
              ? ANALYTICS_COPY.notAVendor
              : errorMessageFor(analytics.error)
          }
          onRetry={isFinal(analytics.error) ? undefined : handleRetry}
        />
      );
    }
    if (isEmpty) {
      return (
        <EmptyState
          title={ANALYTICS_COPY.emptyTitle(periodLabel(period))}
          message={ANALYTICS_COPY.emptyMessage}
        />
      );
    }
    return (
      <>
        <AnalyticsTotals totals={data?.totals} />
        <div className={styles.tables}>
          <AnalyticsCategories buckets={data?.topCategories} />
          <AnalyticsSizes buckets={data?.sizeDistribution} />
        </div>
      </>
    );
  }

  return (
    <section className={styles.panel} aria-labelledby={MONTH_HEADING_ID}>
      <AnalyticsMonthNav period={period} latestPeriod={latestPeriod} headingId={MONTH_HEADING_ID} />
      <PrivacyNote>{ANALYTICS_COPY.privacy}</PrivacyNote>
      {content()}
    </section>
  );
}
