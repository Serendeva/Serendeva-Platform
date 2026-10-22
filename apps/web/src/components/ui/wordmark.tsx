import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './ui.module.css';

interface WordmarkProps {
  /** `lg` in the top bar, `sm` in the footer (AGENTS/DESIGN_SYSTEM.md §1). */
  readonly size?: 'lg' | 'sm';
  readonly href?: string;
}

export function Wordmark({ size = 'lg', href = '/' }: WordmarkProps): ReactNode {
  return (
    <Link
      href={href}
      className={`${styles.wordmark} ${size === 'lg' ? styles.wordmarkLg : styles.wordmarkSm}`}
      aria-label="Séréndeva home"
    >
      SÉRÉNDEVA
    </Link>
  );
}
