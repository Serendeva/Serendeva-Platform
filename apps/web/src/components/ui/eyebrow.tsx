import type { ReactNode } from 'react';
import styles from './ui.module.css';

/** Small champagne label above a heading. Uses `accentText`, not `accent`, so it is readable on ivory. */
export function Eyebrow({ children }: { readonly children: ReactNode }): ReactNode {
  return <p className={styles.eyebrow}>{children}</p>;
}
