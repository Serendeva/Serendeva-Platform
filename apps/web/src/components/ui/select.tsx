import type { ReactElement, SelectHTMLAttributes } from 'react';
import { FormField } from './form-field';
import styles from './ui.module.css';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> {
  readonly label: string;
  readonly options: readonly SelectOption[];
  /** An empty first choice, for a field that may be left unset ("No style"). */
  readonly placeholder?: string;
  readonly helper?: string;
  readonly error?: string;
  readonly id?: string;
}

/**
 * A labelled choice from a short list. A native `select`: the browser gives keyboard, screen-reader
 * and phone behaviour for free, styled like `Input` (DESIGN_SYSTEM.md §5.1).
 */
export function Select({
  label,
  options,
  placeholder,
  helper,
  error,
  id,
  className,
  ...rest
}: SelectProps): ReactElement {
  return (
    <FormField label={label} helper={helper} error={error} id={id}>
      {(control) => (
        <select
          className={[styles.input, styles.select, className].filter(Boolean).join(' ')}
          {...control}
          {...rest}
        >
          {placeholder === undefined ? null : <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </FormField>
  );
}
