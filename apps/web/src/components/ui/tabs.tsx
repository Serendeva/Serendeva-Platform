'use client';

import * as RadixTabs from '@radix-ui/react-tabs';
import type { ReactElement, ReactNode } from 'react';
import styles from './widgets.module.css';

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
  readonly isDisabled?: boolean;
}

interface TabsProps {
  /** Names the set for screen readers, e.g. "Item sections". */
  readonly label: string;
  readonly items: readonly TabItem[];
  /** Pass with `onValueChange` to control which tab is open. */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (id: string) => void;
}

/** Sections that share one space: arrow keys move between tabs and open them. */
export function Tabs({
  label,
  items,
  value,
  defaultValue,
  onValueChange,
}: TabsProps): ReactElement | null {
  if (items.length === 0) return null;
  const firstEnabled = items.find((item) => !item.isDisabled)?.id;

  return (
    <RadixTabs.Root
      className={styles.tabs}
      value={value}
      defaultValue={defaultValue ?? firstEnabled}
      onValueChange={onValueChange}
    >
      <RadixTabs.List className={styles.tabList} aria-label={label}>
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.id}
            className={styles.tab}
            value={item.id}
            disabled={item.isDisabled}
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.id} className={styles.tabPanel} value={item.id}>
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
