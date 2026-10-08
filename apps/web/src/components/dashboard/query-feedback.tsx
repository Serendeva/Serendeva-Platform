import type { ReactNode } from 'react';
import { ErrorState } from '@/components/ui/error-state';
import type { QueryResultLike } from '@/lib/view-state';
import styles from '@/styles/dashboard.module.css';

interface QueryErrorStateProps {
  readonly query: QueryResultLike<unknown>;
  /** From `useOnlineStatus`, passed in so views never read `window` while rendering. */
  readonly online: boolean;
}

/** Offline or failed load with a retry; the offline wording comes from the paused fetch or `online`. */
export function QueryErrorState({ query, online }: QueryErrorStateProps): ReactNode {
  return (
    <ErrorState
      error={query.error}
      context={{ paused: query.fetchStatus === 'paused', online }}
      onRetry={() => {
        void query.refetch();
      }}
    />
  );
}

/** Data stays on screen when a refresh is paused or fails (AGENTS/DESIGN_SYSTEM.md §7.1). */
export function StaleNote({ paused }: { readonly paused: boolean }): ReactNode {
  return (
    <p role="status" className={styles.staleNote}>
      {paused
        ? "Updating when you're back online."
        : "We couldn't refresh this just now. Showing what we last loaded."}
    </p>
  );
}
