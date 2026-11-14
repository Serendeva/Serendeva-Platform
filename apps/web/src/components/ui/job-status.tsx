import type { ReactNode } from 'react';
import { Button } from './button';
import { Card } from './card';
import { AlertCircleIcon, CheckCircleIcon } from './icons';
import styles from './ui.module.css';

export type JobState = 'queued' | 'processing' | 'completed' | 'failed';

interface JobStatusProps {
  readonly state: JobState;
  /** What the job is for, e.g. the garment's name. */
  readonly title: string;
  /** What is happening or what to do next, in plain words (DESIGN_SYSTEM.md §7.1). */
  readonly message: string;
  /** A small picture of the thing being made, shown before the text. */
  readonly thumbnail?: ReactNode;
  /** The one thing the person can do about it, e.g. "View". */
  readonly action?: { readonly label: string; readonly onClick: () => void };
}

/**
 * The async-job row (DESIGN_SYSTEM.md §7.1): what is being made, where it is, and what to do next.
 * Queued and processing show a 2 px indeterminate bar (the API sends no percentage); completed and
 * failed show their outcome in words and an icon, never by colour alone.
 */
export function JobStatus({ state, title, message, thumbnail, action }: JobStatusProps): ReactNode {
  const isWorking = state === 'queued' || state === 'processing';

  return (
    <Card className={styles.jobStatus}>
      <div className={styles.jobRow}>
        {/* One announcement per change ("<title>, <message>"); the action stays its own control. */}
        <div aria-live="polite" aria-atomic="true" className={styles.jobInfo}>
          {thumbnail ? <div className={styles.jobThumbnail}>{thumbnail}</div> : null}
          <div className={styles.jobText}>
            <span className={styles.jobTitle}>{title}</span>
            <span className={styles.jobMessage}>
              {state === 'completed' ? (
                <CheckCircleIcon size={16} className={styles.jobOk} />
              ) : null}
              {state === 'failed' ? (
                <AlertCircleIcon size={16} className={styles.jobFailed} />
              ) : null}
              {message}
            </span>
          </div>
        </div>
        {action ? (
          <Button variant="ghost" size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        ) : null}
      </div>
      {isWorking ? (
        <div role="progressbar" aria-label={`${title} progress`} className={styles.progress}>
          <div className={styles.progressSegment} />
        </div>
      ) : null}
    </Card>
  );
}
