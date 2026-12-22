import Link from 'next/link';
import { LegalLinks } from '@/components/legal/legal-links';
import { ButtonLink } from '@/components/ui/button';
import { Wordmark } from '@/components/ui/wordmark';
import styles from '@/app/landing.module.css';

export function CtaFooterSection(): React.ReactNode {
  return (
    <>
      <section id="contact" className={styles.cta}>
        <div className={styles.ctaInner}>
          <h2 className={styles.display}>
            Experience SÉRÉNDEVA
            <br />
            on Mobile
          </h2>
          <p className={styles.ctaText}>
            Use the app for uploads, avatar creation and your day-to-day wardrobe. Use the web
            portal to see what the platform has processed.
          </p>
          <div className={styles.buttonRow}>
            <ButtonLink href="/register" variant="inverse" size="lg">
              Create account
            </ButtonLink>
            <ButtonLink href="/login" variant="inverse" size="lg">
              Sign In
            </ButtonLink>
          </div>
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Wordmark size="sm" />
          <nav className={styles.footerLinks} aria-label="Footer">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/login">Sign In</Link>
            <LegalLinks />
          </nav>
          <span>© 2026 SÉRÉNDEVA. Digital wardrobe curation.</span>
        </div>
      </footer>
    </>
  );
}
