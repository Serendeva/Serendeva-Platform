import { useId, type ReactNode } from 'react';
import { AlertCircleIcon } from './icons';
import styles from './ui.module.css';

/** What a control inside a `FormField` must spread onto itself. */
export interface FormControlProps {
  readonly id: string;
  readonly 'aria-describedby'?: string;
  readonly 'aria-invalid'?: true;
}

interface FormFieldProps {
  /** Shown above the control and tied to it; never use a placeholder as the label. */
  readonly label: string;
  readonly helper?: string;
  /** Replaces the helper: icon + text, and the control is marked invalid. */
  readonly error?: string;
  readonly id?: string;
  readonly children: (control: FormControlProps) => ReactNode;
}

/** Label, control, helper and error wired together for assistive technology (DESIGN_SYSTEM.md §5.1). */
export function FormField({ label, helper, error, id, children }: FormFieldProps): ReactNode {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const helperId = `${controlId}-helper`;
  const errorId = `${controlId}-error`;
  const describedBy = error ? errorId : helper ? helperId : undefined;

  return (
    <div className={styles.field}>
      <label htmlFor={controlId} className={styles.fieldLabel}>
        {label}
      </label>
      {children({
        id: controlId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
      })}
      {error ? (
        <p id={errorId} className={styles.fieldError}>
          <AlertCircleIcon size={16} />
          {error}
        </p>
      ) : helper ? (
        <p id={helperId} className={styles.fieldHelper}>
          {helper}
        </p>
      ) : null}
    </div>
  );
}
