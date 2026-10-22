import type { HTMLAttributes, ReactNode } from 'react';
import styles from './ui.module.css';

/** `surface` panel, 20 px radius, hairline + level-1 shadow. */
export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>): ReactNode {
  return <div className={[styles.card, className].filter(Boolean).join(' ')} {...rest} />;
}
