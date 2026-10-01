import type { ReactNode } from 'react';
import styles from './skeleton.module.css';

export type SkeletonVariant = 'line' | 'title' | 'metric' | 'block';

interface SkeletonProps {
  /** Matches the final element's height so the layout does not jump when data arrives. */
  readonly variant?: SkeletonVariant;
  readonly width?: 'full' | 'short';
}

/** Placeholder for content that is loading. Hidden from assistive tech: the parent region sets `aria-busy`. */
export function Skeleton({ variant = 'line', width = 'full' }: SkeletonProps): ReactNode {
  return (
    <span aria-hidden="true" className={`${styles.skeleton} ${styles[variant]} ${styles[width]}`} />
  );
}
