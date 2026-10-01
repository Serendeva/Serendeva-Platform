import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { getErrorKind, getErrorMessage, type ErrorContext } from '@/lib/error-messages';
import { Button, ButtonLink } from './button';
import styles from './error-state.module.css';

interface ErrorStateProps {
  readonly error: unknown;
  readonly context?: ErrorContext;
  readonly onRetry?: () => void;
}

/** A failed load, in plain language: never a code, status or stack. An ended session offers "Sign in" instead of a retry. */
export function ErrorState({ error, context, onRetry }: ErrorStateProps): ReactNode {
  const needsSignIn = getErrorKind(error, context) === 'unauthorized';

  return (
    <div role="alert" className={styles.errorState}>
      <CircleAlert className={styles.icon} size={20} strokeWidth={1.5} aria-hidden />
      <div className={styles.body}>
        <p className={styles.message}>{getErrorMessage(error, context)}</p>
        {needsSignIn ? (
          <ButtonLink href="/login">Sign in</ButtonLink>
        ) : onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
    </div>
  );
}
