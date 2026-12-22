import Link from 'next/link';
import { SiteFooter } from '@/components/layout/site-footer';
import { ButtonLink } from '@/components/ui/button';
import { SITE_COPY } from '@/content/site';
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
      <SiteFooter
        links={
          <>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/catalog">Catalog</Link>
            <Link href="/login">Sign In</Link>
          </>
        }
        copyright={`${SITE_COPY.copyright}. Digital wardrobe curation.`}
      />
    </>
  );
}
