import type { ReactNode } from 'react';
import { Button } from './button';
import { AlertCircleIcon } from './icons';
import styles from './ui.module.css';

interface ErrorStateProps {
  /** Plain words from `errorMessageFor` (src/lib/error-messages.ts), never a code. */
  readonly message: string;
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
}

/** A failure shown in place of the content that could not load, with a way to try again. */
export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps): ReactNode {
  return (
    <div role="alert" className={styles.errorState}>
      <AlertCircleIcon size={20} />
      <p className={styles.errorMessage}>{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
