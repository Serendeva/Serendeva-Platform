import type { ReactNode } from 'react';
import Link from 'next/link';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '@/styles/dashboard.module.css';

export default function DashboardLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main">
        Skip to content
      </a>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Wordmark />
          <nav className={styles.nav} aria-label="Dashboard">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/analytics">Analytics</Link>
            <Link href="/settings">Settings</Link>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={styles.content}>
        {children}
      </main>
    </div>
  );
}
