import { LoaderCircle } from 'lucide-react';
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

interface ButtonLoadingProps {
  /** Shows a spinner, keeps the button's width and ignores clicks while work is in flight. */
  readonly loading?: boolean;
}

function buttonClass(
  { variant = 'primary', size = 'md', fullWidth, loading }: ButtonStyleProps & ButtonLoadingProps,
  extra?: string,
): string {
  return [
    styles.button,
    styles[variant],
    size === 'md' ? null : styles[size],
    fullWidth ? styles.fullWidth : null,
    loading ? styles.loading : null,
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyleProps & ButtonLoadingProps;

/** Atelier button: black 20 px-radius shape with a tracked 12 px label. One `primary` per screen. */
export function Button({
  variant,
  size,
  fullWidth,
  loading = false,
  type = 'button',
  className,
  children,
  onClick,
  ...rest
}: ButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, fullWidth, loading }, className)}
      aria-busy={loading || undefined}
      onClick={(event) => {
        // Not `disabled`: that would drop focus. Blocking the click also stops a form submit.
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      {...rest}
    >
      <span className={styles.buttonLabel}>{children}</span>
      {loading ? (
        <LoaderCircle className={styles.spinner} size={16} strokeWidth={1.5} aria-hidden />
      ) : null}
    </button>
  );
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
  return (
    <Link href={href} className={buttonClass({ variant, size, fullWidth }, className)} {...rest} />
  );
}
