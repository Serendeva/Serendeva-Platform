import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { THEME_COOKIE, parseThemePreference } from '@/lib/theme';
import styles from '@/styles/dashboard.module.css';

export default async function SettingsPage(): Promise<ReactNode> {
  const preference = parseThemePreference((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <main className={styles.card}>
      <h1>Settings</h1>
      <p className={styles.muted}>
        Vendor settings are intentionally unavailable until the vendor module leaves its placeholder
        state.
      </p>
      <h2>Appearance</h2>
      <p className={styles.muted}>Follow your device, or pick light or dark.</p>
      <ThemeToggle initial={preference} />
    </main>
  );
}
