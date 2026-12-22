import type { ReactElement } from 'react';
import { SiteFooter } from '@/components/layout/site-footer';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Wordmark } from '@/components/ui/wordmark';
import { DRAFT_NOTICE, LEGAL_PAGE_COPY, type LegalDocument } from '@/content/legal';
import styles from '@/styles/legal.module.css';

const UPDATED_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** "22 December 2026" from the document's ISO date. */
export function formatUpdatedOn(isoDate: string): string {
  return UPDATED_FORMAT.format(new Date(`${isoDate}T00:00:00Z`));
}

interface LegalPageProps {
  readonly document: LegalDocument;
}

/**
 * A public text page (/privacy, /terms): top bar, title, draft notice, contents, sections. It is
 * server-rendered with no data fetching and no client JS of its own; do not force it static (the
 * root layout reads the theme cookie and the per-request CSP nonce).
 */
export function LegalPage({ document }: LegalPageProps): ReactElement {
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          {/* The wordmark links home, so the bar needs no second way back. */}
          <Wordmark />
        </div>
      </header>

      <main className={styles.main}>
        <article className={styles.article} aria-labelledby="legal-title">
          <header className={styles.header}>
            <Eyebrow>{document.eyebrow}</Eyebrow>
            <h1 id="legal-title">{document.title}</h1>
            <p className={styles.summary}>{document.summary}</p>
            <p className={styles.updated}>
              {LEGAL_PAGE_COPY.updated}{' '}
              <time dateTime={document.updatedOn}>{formatUpdatedOn(document.updatedOn)}</time>
            </p>
            <div className={styles.draft} role="note">
              <Badge tone="warning">{LEGAL_PAGE_COPY.draftBadge}</Badge>
              <p>{DRAFT_NOTICE}</p>
            </div>
          </header>

          <nav className={styles.contents} aria-label={LEGAL_PAGE_COPY.contents}>
            <Card>
              <ol>
                {document.sections.map((section) => (
                  <li key={section.id}>
                    <a href={`#${section.id}`}>{section.heading}</a>
                  </li>
                ))}
              </ol>
            </Card>
          </nav>

          {/* Plain sections: the contents list and the headings are the way around, not landmarks. */}
          {document.sections.map((section) => (
            <section key={section.id} id={section.id} className={styles.section}>
              <h2>{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.items ? (
                <ul>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
