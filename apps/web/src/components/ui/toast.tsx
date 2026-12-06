'use client';

import * as RadixToast from '@radix-ui/react-toast';
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Button } from './button';
import styles from './data.module.css';
import { CloseIcon } from './icons';

export interface ToastMessage {
  readonly title: string;
  /** At most one thing to do about it. It goes when the toast does, so never make it the only way. */
  readonly action?: { readonly label: string; readonly onClick: () => void };
}

type ShowToast = (message: ToastMessage) => void;

const ToastContext = createContext<ShowToast | null>(null);

const TOAST_DURATION_MS = 4000;

/**
 * Holds the toasts and draws them at the top of the page. They are announced politely, stay for
 * 4 s, and pause while hovered or focused (DESIGN_SYSTEM.md §5.1). F8 moves focus to them.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [toasts, setToasts] = useState<readonly (ToastMessage & { readonly id: number })[]>([]);
  const nextId = useRef(0);

  const show = useCallback<ShowToast>((message) => {
    nextId.current += 1;
    const id = nextId.current;
    setToasts((current) => [...current, { ...message, id }]);
  }, []);

  const handleClose = (id: number): void => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  };

  return (
    <ToastContext.Provider value={show}>
      <RadixToast.Provider duration={TOAST_DURATION_MS} swipeDirection="up">
        {children}
        {toasts.map(({ id, title, action }) => (
          <RadixToast.Root
            key={id}
            // Radix's name for a polite announcement; "foreground" would interrupt.
            type="background"
            className={styles.toast}
            onOpenChange={(isOpen) => {
              if (!isOpen) handleClose(id);
            }}
          >
            <RadixToast.Title className={styles.toastTitle}>{title}</RadixToast.Title>
            {action ? (
              <RadixToast.Action asChild altText={action.label}>
                <Button variant="secondary" size="sm" onClick={action.onClick}>
                  {action.label}
                </Button>
              </RadixToast.Action>
            ) : null}
            <RadixToast.Close className={styles.toastClose} aria-label="Dismiss">
              <CloseIcon size={20} />
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport className={styles.viewport} />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}

/** Shows a toast. Needs a `ToastProvider` above the caller. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it.');
  return show;
}
