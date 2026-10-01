import type { ReactNode } from 'react';
import styles from './empty-state.module.css';

interface EmptyStateProps {
  readonly title: string;
  /** One calm sentence that invites rather than scolds (AGENTS/DESIGN_SYSTEM.md §8). */
  readonly description?: string;
  /** At most one action; leave it out when the user has nothing to do yet. */
  readonly action?: ReactNode;
  readonly headingLevel?: 'h1' | 'h2' | 'h3';
}

export function EmptyState({
  title,
  description,
  action,
  headingLevel: Heading = 'h2',
}: EmptyStateProps): ReactNode {
  return (
    <div className={styles.emptyState}>
      <Heading className={styles.title}>{title}</Heading>
      {description ? <p className={styles.description}>{description}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
