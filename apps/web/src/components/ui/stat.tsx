import type { ReactNode } from 'react';
import { Card } from './card';
import { Skeleton } from './skeleton';
import styles from './stat.module.css';

interface StatProps {
  readonly label: string;
  /** `0` is a real value and shows as `0`; pass `loading` instead of a placeholder while it is unknown. */
  readonly value?: number | string;
  readonly caption?: string;
  readonly loading?: boolean;
  /** `number` is the big Playfair metric; `text` is for short words such as a status. */
  readonly variant?: 'number' | 'text';
}

/** Label, metric and optional caption in a `Card`. The skeleton is the same height as the metric. */
export function Stat({
  label,
  value,
  caption,
  loading = false,
  variant = 'number',
}: StatProps): ReactNode {
  return (
    <Card aria-busy={loading || undefined}>
      <dl className={styles.stat}>
        <dt className={styles.label}>{label}</dt>
        <dd className={styles.value}>
          {loading ? (
            <Skeleton variant="metric" width="short" />
          ) : (
            <span className={styles[variant]}>{value}</span>
          )}
        </dd>
      </dl>
      {caption ? <p className={styles.caption}>{caption}</p> : null}
    </Card>
  );
}
