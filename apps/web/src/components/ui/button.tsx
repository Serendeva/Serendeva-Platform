import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './ui.module.css';

export type ButtonVariant = 'primary' | 'inverse' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonStyleProps {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly fullWidth?: boolean;
}

function buttonClass(
  { variant = 'primary', size = 'md', fullWidth }: ButtonStyleProps,
  extra?: string,
): string {
  return [
    styles.button,
    styles[variant],
    size === 'md' ? null : styles[size],
    fullWidth ? styles.fullWidth : null,
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyleProps;

/** Atelier button: black 20 px-radius shape with a tracked 12 px label. One `primary` per screen. */
export function Button({
  variant,
  size,
  fullWidth,
  type = 'button',
  className,
  ...rest
}: ButtonProps): ReactNode {
  return <button type={type} className={buttonClass({ variant, size, fullWidth }, className)} {...rest} />;
}

type ButtonLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> &
  ButtonStyleProps & { readonly href: string };

/** A navigation link that looks like a `Button`. */
export function ButtonLink({
  variant,
  size,
  fullWidth,
  className,
  href,
  ...rest
}: ButtonLinkProps): ReactNode {
  return <Link href={href} className={buttonClass({ variant, size, fullWidth }, className)} {...rest} />;
}
