'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import type { ReactElement, ReactNode } from 'react';
import { CloseIcon } from './icons';
import styles from './widgets.module.css';

interface DialogProps {
  /** The button that opens it. Focus returns here when it closes. */
  readonly trigger: ReactElement;
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
  /** Buttons along the bottom. A destructive confirm uses `danger` and names what is deleted. */
  readonly actions?: ReactNode;
  /** Pass with `onOpenChange` to control it, e.g. to close after saving. */
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

/** A modal panel: focus is trapped inside, Escape or the scrim closes it (DESIGN_SYSTEM.md §5.1). */
export function Dialog({
  trigger,
  title,
  description,
  children,
  actions,
  open,
  onOpenChange,
}: DialogProps): ReactElement {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={styles.scrim} />
        {/* Radix warns unless a dialog with no description says so explicitly. */}
        <RadixDialog.Content
          className={styles.dialog}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <div className={styles.dialogHeader}>
            <RadixDialog.Title className={styles.dialogTitle}>{title}</RadixDialog.Title>
            <RadixDialog.Close className={styles.close} aria-label="Close">
              <CloseIcon size={20} />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className={styles.dialogDescription}>
              {description}
            </RadixDialog.Description>
          ) : null}
          {children}
          {actions ? <div className={styles.dialogActions}>{actions}</div> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
