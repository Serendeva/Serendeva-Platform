import type { ReactNode } from 'react';
import { Button } from './button';
import styles from './ui.module.css';

interface EmptyStateProps {
  readonly title: string;
  readonly message: string;
  /** The one thing the person can do about it, e.g. "Add garment". Needs `onAction` too. */
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

/** Fills the space where content would be when there is none: nothing yet, or nothing matching. */
export function EmptyState({ title, message, actionLabel, onAction }: EmptyStateProps): ReactNode {
  return (
    <div className={styles.emptyState}>
      <h2 className={styles.emptyTitle}>{title}</h2>
      <p className={styles.emptyMessage}>{message}</p>
      {actionLabel && onAction ? <Button onClick={onAction}>{actionLabel}</Button> : null}
    </div>
  );
}
