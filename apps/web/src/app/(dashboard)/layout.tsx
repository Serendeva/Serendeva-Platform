import type { ReactNode } from 'react';
import Link from 'next/link';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { LegalLinks } from '@/components/legal/legal-links';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '@/styles/dashboard.module.css';

export default function DashboardLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <section className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Wordmark />
          <nav className={styles.nav} aria-label="Dashboard">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/analytics">Analytics</Link>
            <Link href="/settings">Settings</Link>
            <SignOutButton />
          </nav>
        </div>
      </header>
      <div className={styles.content}>{children}</div>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>© 2026 SÉRÉNDEVA</span>
          <nav className={styles.footerLinks} aria-label="Footer">
            <LegalLinks />
          </nav>
        </div>
      </footer>
    </section>
  );
}
