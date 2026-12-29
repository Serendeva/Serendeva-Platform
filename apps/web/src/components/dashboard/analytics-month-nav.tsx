import { useEffect, useRef, type ReactElement } from 'react';
import { ANALYTICS_COPY } from '@/content/analytics';
import { ANALYTICS_FIRST_PERIOD, periodLabel, shiftPeriod } from '@/lib/analytics-period';
import styles from '@/styles/analytics.module.css';
import { AnalyticsMonthStep } from './analytics-month-step';

interface AnalyticsMonthNavProps {
  /** The month on screen, `YYYY-MM`. */
  readonly period: string;
  /** The current month: there is nothing after it to show. */
  readonly latestPeriod: string;
  /** The id the month's heading carries, so the page's section can be named by it. */
  readonly headingId: string;
}

/** The month as a heading, with the month before and after as links; the month lives in the URL. */
export function AnalyticsMonthNav({
  period,
  latestPeriod,
  headingId,
}: AnalyticsMonthNavProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  const shownPeriod = useRef(period);

  // After a step, the link that was pressed may be gone (a disabled button at either end), and
  // nothing else says the month changed: focus goes to the new month's heading. Never on first load.
  useEffect(() => {
    if (shownPeriod.current === period) return;
    shownPeriod.current = period;
    heading.current?.focus();
  }, [period]);

  return (
    <div className={styles.month}>
      <h2 id={headingId} ref={heading} tabIndex={-1}>
        {periodLabel(period)}
      </h2>
      <nav aria-label={ANALYTICS_COPY.monthsNav} className={styles.monthLinks}>
        <AnalyticsMonthStep
          label={ANALYTICS_COPY.previousMonth}
          target={period > ANALYTICS_FIRST_PERIOD ? shiftPeriod(period, -1) : null}
          latestPeriod={latestPeriod}
        />
        <AnalyticsMonthStep
          label={ANALYTICS_COPY.nextMonth}
          target={period < latestPeriod ? shiftPeriod(period, 1) : null}
          latestPeriod={latestPeriod}
        />
      </nav>
    </div>
  );
}
