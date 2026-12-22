import Link from 'next/link';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SITE_COPY } from '@/content/site';
import { SiteFooter } from '../site-footer';

describe('SiteFooter', () => {
  it('should give the wordmark, the legal links and the copyright line', () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    expect(html.startsWith('<footer')).toBe(true);
    expect(html).toContain('href="/"');
    expect(html).toContain(`aria-label="${SITE_COPY.footerNav}"`);
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain(SITE_COPY.copyright);
  });

  it('should put extra links before the legal ones, and take a longer copyright line', () => {
    const html = renderToStaticMarkup(
      <SiteFooter
        links={<Link href="/login">Sign In</Link>}
        copyright={`${SITE_COPY.copyright}. Digital wardrobe curation.`}
      />,
    );
    expect(html.indexOf('href="/login"')).toBeLessThan(html.indexOf('href="/privacy"'));
    expect(html).toContain('Digital wardrobe curation.');
  });
});
