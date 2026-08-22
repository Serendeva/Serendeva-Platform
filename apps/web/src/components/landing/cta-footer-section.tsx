import Link from 'next/link';
import styles from '@/app/landing.module.css';

export function CtaFooterSection(): React.ReactNode {
  return (
    <>
      <section id="contact" className={styles.darkCta}>
        <div className={styles.darkCtaInner}>
          <h2 className={styles.ctaTitle}>Experience Séréndeva on Mobile</h2>
          <p className={styles.ctaText}>
            Use the app for uploads, avatar creation, and day-to-day wardrobe workflows. Use the web
            portal to inspect what the platform has processed.
          </p>
          <div className={styles.buttonRow} style={{ justifyContent: 'center' }}>
            <Link href="/register" className={`${styles.button} ${styles.buttonSecondary}`}>
              Create account
            </Link>
            <Link href="/login" className={`${styles.button} ${styles.buttonSecondary}`}>
              Sign in
            </Link>
          </div>
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.brand}>SÉRÉNDEVA</div>
          <div className={styles.footerLinks}>
            <Link href="/settings">Settings</Link>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
          </div>
          <div>© 2026 Séréndeva. Digital wardrobe curation.</div>
        </div>
      </footer>
    </>
  );
}
