import type { ReactNode } from 'react';
import { LockIcon } from './icons';
import styles from './ui.module.css';

interface PrivacyNoteProps {
  /** One plain-language line: why we ask, or how the data is used. */
  readonly children: string;
}

/** A lock and one line on a muted panel: the "why we ask / how it's used" note (DESIGN_SYSTEM.md §5.1). */
export function PrivacyNote({ children }: PrivacyNoteProps): ReactNode {
  return (
    <div className={styles.privacyNote}>
      <LockIcon size={20} />
      <p>{children}</p>
    </div>
  );
}
