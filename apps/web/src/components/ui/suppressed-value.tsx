import type { ReactElement } from 'react';
import { SUPPRESSED_COPY } from '@/content/kit';
import styles from './ui.module.css';

/**
 * A number the API withholds because fewer than 20 people are behind it (DESIGN_SYSTEM.md §5.3):
 * a hatched `surfaceMuted` patch with words, and no number, not even a hint at one.
 */
export function SuppressedValue(): ReactElement {
  return <span className={styles.suppressed}>{SUPPRESSED_COPY}</span>;
}
