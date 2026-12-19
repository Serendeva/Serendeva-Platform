'use client';

import type { MouseEvent, ReactElement } from 'react';
import styles from './data.module.css';
import { AlertCircleIcon } from './icons';

export interface FormError {
  /** The `id` of the control to fix. */
  readonly fieldId: string;
  readonly message: string;
}

/**
 * The problems of a whole form, above it, each linking to its field. Forms show it when there are
 * more than three errors (DESIGN_SYSTEM.md §6); the fields keep their own messages.
 */
export function FormErrorSummary({
  errors,
}: {
  readonly errors: readonly FormError[];
}): ReactElement | null {
  if (errors.length === 0) return null;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>, fieldId: string): void => {
    const field = document.getElementById(fieldId);
    if (!field) return;
    // Following the link alone scrolls to the field without focusing it.
    event.preventDefault();
    field.focus();
  };

  return (
    <div role="alert" className={styles.summary}>
      <AlertCircleIcon size={20} />
      <div>
        <p className={styles.summaryTitle}>Check these fields</p>
        <ul className={styles.summaryList}>
          {errors.map(({ fieldId, message }) => (
            <li key={`${fieldId}:${message}`}>
              <a
                className={styles.summaryLink}
                href={`#${fieldId}`}
                onClick={(event) => handleClick(event, fieldId)}
              >
                {message}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
