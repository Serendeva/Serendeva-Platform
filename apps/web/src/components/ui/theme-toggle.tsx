'use client';

import { useState, type ReactNode } from 'react';
import {
  THEME_PREFERENCES,
  themeAttributeFor,
  themeCookieString,
  type ThemePreference,
} from '@/lib/theme';
import styles from './ui.module.css';

const LABELS: Readonly<Record<ThemePreference, string>> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

interface ThemeToggleProps {
  /** The preference the server read from the cookie, so the first render matches the page. */
  readonly initial: ThemePreference;
}

/** Light / Dark / System. Stores the choice in a cookie and applies it at once, without a reload. */
export function ThemeToggle({ initial }: ThemeToggleProps): ReactNode {
  const [preference, setPreference] = useState<ThemePreference>(initial);

  const handleSelect = (next: ThemePreference): void => {
    document.cookie = themeCookieString(next);
    const attribute = themeAttributeFor(next);
    if (attribute) document.documentElement.dataset.theme = attribute;
    else delete document.documentElement.dataset.theme;
    setPreference(next);
  };

  return (
    <div role="group" aria-label="Appearance" className={styles.segmented}>
      {THEME_PREFERENCES.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={preference === option}
          className={styles.segment}
          onClick={() => handleSelect(option)}
        >
          {LABELS[option]}
        </button>
      ))}
    </div>
  );
}
