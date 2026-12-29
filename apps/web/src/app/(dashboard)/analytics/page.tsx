import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { AnalyticsPanel } from '@/components/dashboard/analytics-panel';
import { ANALYTICS_COPY } from '@/content/analytics';
import { periodFromQuery, periodOf } from '@/lib/analytics-period';
import styles from '@/styles/dashboard.module.css';

export const metadata: Metadata = { title: 'Analytics — Séréndeva' };

interface AnalyticsPageProps {
  readonly searchParams: Promise<{ readonly period?: string | string[] }>;
}

/** The month is read here, once, so the server's HTML and the client agree on it. */
export default async function AnalyticsPage({
  searchParams,
}: AnalyticsPageProps): Promise<ReactElement> {
  const { period } = await searchParams;
  const latest = periodOf(new Date());
  return (
    <main>
      <div className={styles.header}>
        <div>
          <h1>{ANALYTICS_COPY.title}</h1>
          <p>{ANALYTICS_COPY.intro}</p>
        </div>
      </div>
      <AnalyticsPanel
        period={periodFromQuery(typeof period === 'string' ? period : null, latest)}
        latestPeriod={latest}
      />
    </main>
  );
}
