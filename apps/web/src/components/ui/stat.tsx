import type { ReactNode } from 'react';
import styles from './ui.module.css';

interface StatProps {
  readonly label: string;
  /** Already formatted for the locale (numbers via `@serendeva/utils`). */
  readonly value: string;
  /** What changed, in words: "+12% this month". */
  readonly delta?: string;
}

/** A caption, a big tabular number and an optional change: dashboard and analytics headlines. */
export function Stat({ label, value, delta }: StatProps): ReactNode {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>{value}</span>
      {delta ? <span className={styles.statDelta}>{delta}</span> : null}
    </div>
  );
}
