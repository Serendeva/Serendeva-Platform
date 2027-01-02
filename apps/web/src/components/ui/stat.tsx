import type { ReactNode } from 'react';
import { SuppressedValue } from './suppressed-value';
import styles from './ui.module.css';

/** A number to show, with an optional change, or one withheld by k-anonymity, with neither. */
type StatProps = { readonly label: string } & (
  | {
      /** Already formatted for the locale (numbers via `@serendeva/utils`). */
      readonly value: string;
      /** What changed, in words: "+12% this month". */
      readonly delta?: string;
      readonly isSuppressed?: false;
    }
  | {
      readonly isSuppressed: true;
      readonly value?: undefined;
      /** A change would hint at the withheld number (DESIGN_SYSTEM.md §5.3). */
      readonly delta?: undefined;
    }
);

/** A caption, a big tabular number and an optional change: dashboard and analytics headlines. */
export function Stat({ label, value, delta, isSuppressed }: StatProps): ReactNode {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      {isSuppressed ? (
        <SuppressedValue />
      ) : (
        <>
          <span className={styles.statValue}>{value}</span>
          {delta ? <span className={styles.statDelta}>{delta}</span> : null}
        </>
      )}
    </div>
  );
}
