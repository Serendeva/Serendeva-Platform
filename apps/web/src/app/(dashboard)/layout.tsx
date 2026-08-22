import type { ReactNode } from 'react';
import Link from 'next/link';
import styles from '@/styles/dashboard.module.css';

export default function DashboardLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <section className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Link href="/" className={styles.brand}>
            SÉRÉNDEVA
          </Link>
          <nav className={styles.nav} aria-label="Dashboard">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/analytics">Analytics</Link>
            <Link href="/settings">Settings</Link>
          </nav>
        </div>
      </header>
      <div className={styles.content}>{children}</div>
    </section>
  );
}
