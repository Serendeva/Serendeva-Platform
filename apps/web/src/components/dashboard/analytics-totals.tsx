import type { VendorAnalyticsResponse } from '@serendeva/types';
import { formatCount, formatPercent } from '@serendeva/utils';
import type { ReactElement } from 'react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat } from '@/components/ui/stat';
import { ANALYTICS_COPY } from '@/content/analytics';
import styles from '@/styles/analytics.module.css';

const HEADING_ID = 'analytics-totals';
const LABELS = [
  ANALYTICS_COPY.impressions,
  ANALYTICS_COPY.clicks,
  ANALYTICS_COPY.clickThroughRate,
] as const;

interface AnalyticsTotalsProps {
  /** The month's totals; undefined while they load. */
  readonly totals: VendorAnalyticsResponse['totals'] | undefined;
}

/** Impressions, clicks and click-through rate for the month, or words where they are withheld. */
export function AnalyticsTotals({ totals }: AnalyticsTotalsProps): ReactElement {
  return (
    <Card className={styles.totals} role="region" aria-labelledby={HEADING_ID}>
      <h3 id={HEADING_ID}>{ANALYTICS_COPY.totalsTitle}</h3>
      <div className={styles.stats}>
        {totals === undefined ? (
          <>
            <span role="status" className={styles.hidden}>
              {ANALYTICS_COPY.loading}
            </span>
            {LABELS.map((label) => (
              <Skeleton key={label} height="4rem" />
            ))}
          </>
        ) : totals.suppressed ? (
          LABELS.map((label) => <Stat key={label} label={label} isSuppressed />)
        ) : (
          <>
            <Stat label={ANALYTICS_COPY.impressions} value={formatCount(totals.impressions)} />
            <Stat label={ANALYTICS_COPY.clicks} value={formatCount(totals.clicks)} />
            <Stat
              label={ANALYTICS_COPY.clickThroughRate}
              value={formatPercent(totals.clickThroughRate, 2)}
            />
          </>
        )}
      </div>
    </Card>
  );
}
