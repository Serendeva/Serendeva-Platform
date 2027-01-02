import { vendorAnalyticsQuerySchema } from '@serendeva/types';

/**
 * The month the analytics page shows, as `YYYY-MM` in UTC like `GET /vendors/me/analytics`
 * (docs/API_REFERENCE.md). Pure, so the server page and the client agree on it.
 */

/** No vendor existed before 2026 (the vendor module, BL-056), so no earlier month holds numbers. */
export const ANALYTICS_FIRST_PERIOD = '2026-01';

interface MonthParts {
  readonly year: number;
  /** 0 for January, as `Date` counts. */
  readonly monthIndex: number;
}

/** A month the API takes (`@serendeva/types` owns the rule). */
function isPeriod(value: string): boolean {
  return vendorAnalyticsQuerySchema.safeParse({ period: value }).success;
}

function partsOf(period: string): MonthParts {
  if (!isPeriod(period)) throw new Error(`Not a month like 2026-12: ${period}`);
  const [year, month] = period.split('-').map(Number);
  return { year: year ?? 0, monthIndex: (month ?? 1) - 1 };
}

/** The UTC month a moment falls in. */
export function periodOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** `?period` when the API takes it and it lies between the first month and `latest`; else `latest`. */
export function periodFromQuery(value: string | null, latest: string): string {
  return value !== null && isPeriod(value) && value >= ANALYTICS_FIRST_PERIOD && value <= latest
    ? value
    : latest;
}

/** The month `months` before (negative) or after (positive) `period`. */
export function shiftPeriod(period: string, months: number): string {
  const { year, monthIndex } = partsOf(period);
  return periodOf(new Date(Date.UTC(year, monthIndex + months, 1)));
}

/** "December 2026". */
export function periodLabel(period: string, locale = 'en-US'): string {
  const { year, monthIndex } = partsOf(period);
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthIndex, 1)));
}

/** The page's link for a month; the latest month needs no `?period`. */
export function analyticsHref(period: string, latest: string): string {
  return period === latest ? '/analytics' : `/analytics?period=${period}`;
}
