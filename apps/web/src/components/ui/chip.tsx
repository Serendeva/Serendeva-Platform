import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './ui.module.css';

interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'> {
  readonly label: string;
  readonly selected?: boolean;
  /** Shown after the label, e.g. how many items the choice contains. */
  readonly count?: number;
}

/** A selectable pill: category filters and single-choice pickers. */
export function Chip({ label, selected = false, count, className, ...rest }: ChipProps): ReactNode {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={[styles.chip, className].filter(Boolean).join(' ')}
      {...rest}
    >
      {label}
      {count === undefined ? null : <span className={styles.chipCount}>{count}</span>}
    </button>
  );
}
