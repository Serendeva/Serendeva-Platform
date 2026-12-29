import type { ReactElement, TextareaHTMLAttributes } from 'react';
import { FormField } from './form-field';
import styles from './ui.module.css';

interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  readonly label: string;
  readonly helper?: string;
  readonly error?: string;
  readonly id?: string;
}

/** A labelled field for a few lines of text, styled like `Input`; it grows downwards only. */
export function TextArea({
  label,
  helper,
  error,
  id,
  className,
  ...rest
}: TextAreaProps): ReactElement {
  return (
    <FormField label={label} helper={helper} error={error} id={id}>
      {(control) => (
        <textarea
          className={[styles.input, styles.textArea, className].filter(Boolean).join(' ')}
          {...control}
          {...rest}
        />
      )}
    </FormField>
  );
}
