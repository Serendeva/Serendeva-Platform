'use client';

import * as RadixMenu from '@radix-ui/react-dropdown-menu';
import type { ReactElement } from 'react';
import styles from './widgets.module.css';

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly onSelect: () => void;
  readonly isDisabled?: boolean;
  /** Shown in the danger colour; the label must still name the action. */
  readonly isDestructive?: boolean;
}

interface MenuProps {
  /** The button that opens it. Needs its own accessible name. */
  readonly trigger: ReactElement;
  readonly items: readonly MenuItem[];
}

/** A list of actions under a button: arrow keys move, Enter picks, Escape closes. */
export function Menu({ trigger, items }: MenuProps): ReactElement {
  return (
    <RadixMenu.Root>
      <RadixMenu.Trigger asChild>{trigger}</RadixMenu.Trigger>
      <RadixMenu.Portal>
        <RadixMenu.Content className={styles.menu} align="start" sideOffset={8}>
          {items.map((item) => (
            <RadixMenu.Item
              key={item.id}
              className={[styles.menuItem, item.isDestructive ? styles.destructive : null]
                .filter(Boolean)
                .join(' ')}
              disabled={item.isDisabled}
              onSelect={item.onSelect}
            >
              {item.label}
            </RadixMenu.Item>
          ))}
        </RadixMenu.Content>
      </RadixMenu.Portal>
    </RadixMenu.Root>
  );
}
