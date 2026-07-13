import type { ButtonHTMLAttributes, ReactNode } from 'react';

// Placeholder primitive — styling/variants added with the finalized design system.
export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>): ReactNode {
  return <button type="button" {...props} />;
}
