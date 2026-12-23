import type { ReactElement, ReactNode } from 'react';
import { LegalLinks } from '@/components/legal/legal-links';
import { Wordmark } from '@/components/ui/wordmark';
import { SITE_COPY } from '@/content/site';
import styles from '@/styles/site-footer.module.css';

interface SiteFooterProps {
  /** Links shown before Privacy and Terms (the landing adds its own pages). */
  readonly links?: ReactNode;
  readonly copyright?: string;
  /** The portal's row is wider than the landing's and the legal pages'. */
  readonly width?: 'container' | 'wide';
}

/**
 * The one footer of the web app (DESIGN_SYSTEM.md §4.3): wordmark, links, © line. Keep it a direct
 * child of the page, outside any section, so it is the page's contentinfo landmark.
 */
export function SiteFooter({
  links,
  copyright = SITE_COPY.copyright,
  width = 'container',
}: SiteFooterProps): ReactElement {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.inner} ${width === 'wide' ? styles.wide : styles.container}`}>
        <Wordmark size="sm" />
        <nav className={styles.links} aria-label={SITE_COPY.footerNav}>
          {links}
          <LegalLinks />
        </nav>
        <span>{copyright}</span>
      </div>
    </footer>
  );
}
