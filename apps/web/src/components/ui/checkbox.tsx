import { useId, type InputHTMLAttributes, type ReactElement } from 'react';
import styles from './ui.module.css';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  /** Beside the box, and part of its click target. */
  readonly label: string;
  readonly helper?: string;
  readonly id?: string;
}

/** A native checkbox for one yes-or-no setting, its label beside it (DESIGN_SYSTEM.md §5.1). */
export function Checkbox({ label, helper, id, className, ...rest }: CheckboxProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const helperId = `${controlId}-helper`;

  return (
    <div className={styles.checkboxField}>
      <div className={styles.checkboxRow}>
        <input
          type="checkbox"
          id={controlId}
          className={[styles.checkbox, className].filter(Boolean).join(' ')}
          aria-describedby={helper ? helperId : undefined}
          {...rest}
        />
        <label htmlFor={controlId} className={styles.checkboxLabel}>
          {label}
        </label>
      </div>
      {helper ? (
        <p id={helperId} className={styles.fieldHelper}>
          {helper}
        </p>
      ) : null}
    </div>
  );
}
