import type { ReactNode } from 'react';
import Link from 'next/link';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { SiteFooter } from '@/components/layout/site-footer';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '@/styles/dashboard.module.css';

export default function DashboardLayout({ children }: { children: ReactNode }): ReactNode {
  // A div, not a section: inside sectioning content the header and footer lose their landmarks.
  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Wordmark />
          <nav className={styles.nav} aria-label="Dashboard">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/analytics">Analytics</Link>
            <Link href="/api-keys">API keys</Link>
            <Link href="/settings">Settings</Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <div className={styles.content}>{children}</div>
      <SiteFooter width="wide" />
    </div>
  );
}
