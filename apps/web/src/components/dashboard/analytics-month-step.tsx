import type { ReactElement } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { analyticsHref } from '@/lib/analytics-period';

interface AnalyticsMonthStepProps {
  readonly label: string;
  /** The month to go to, or null when there is none that way. */
  readonly target: string | null;
  readonly latestPeriod: string;
}

/** A link to a month, or the same words on a disabled button when there is no month that way. */
export function AnalyticsMonthStep({
  label,
  target,
  latestPeriod,
}: AnalyticsMonthStepProps): ReactElement {
  if (target === null) {
    return (
      <Button variant="secondary" disabled>
        {label}
      </Button>
    );
  }
  return (
    <ButtonLink variant="secondary" href={analyticsHref(target, latestPeriod)}>
      {label}
    </ButtonLink>
  );
}
