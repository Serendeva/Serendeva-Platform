import type { InputHTMLAttributes, ReactNode } from 'react';
import { FormField } from './form-field';
import styles from './ui.module.css';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  readonly label: string;
  readonly helper?: string;
  readonly error?: string;
  readonly id?: string;
}

/** A labelled text field: 48 px high, `md` radius, `borderStrong` outline, focus ring from the base styles. */
export function Input({ label, helper, error, id, className, ...rest }: InputProps): ReactNode {
  return (
    <FormField label={label} helper={helper} error={error} id={id}>
      {(control) => (
        <input
          className={[styles.input, className].filter(Boolean).join(' ')}
          {...control}
          {...rest}
        />
      )}
    </FormField>
  );
}
