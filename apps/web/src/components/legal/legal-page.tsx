import type { ReactElement } from 'react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Wordmark } from '@/components/ui/wordmark';
import { DRAFT_NOTICE, type LegalDocument } from '@/content/legal';
import styles from '@/styles/legal.module.css';
import { LegalLinks } from './legal-links';

const UPDATED_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** "22 December 2026" from the document's ISO date. */
export function formatUpdatedOn(isoDate: string): string {
  return UPDATED_FORMAT.format(new Date(`${isoDate}T00:00:00Z`));
}

interface LegalPageProps {
  readonly document: LegalDocument;
}

/** A public, static text page (/privacy, /terms): top bar, title, draft notice, contents, sections. */
export function LegalPage({ document }: LegalPageProps): ReactElement {
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Wordmark />
          <ButtonLink href="/" variant="secondary" size="sm">
            Back to home
          </ButtonLink>
        </div>
      </header>

      <main className={styles.main}>
        <article className={styles.article} aria-labelledby="legal-title">
          <header className={styles.header}>
            <Eyebrow>{document.eyebrow}</Eyebrow>
            <h1 id="legal-title">{document.title}</h1>
            <p className={styles.summary}>{document.summary}</p>
            <p className={styles.updated}>
              Last updated{' '}
              <time dateTime={document.updatedOn}>{formatUpdatedOn(document.updatedOn)}</time>
            </p>
            <div className={styles.draft} role="note">
              <Badge tone="warning">DRAFT</Badge>
              <p>{DRAFT_NOTICE}</p>
            </div>
          </header>

          <nav className={styles.contents} aria-label="On this page">
            <ol>
              {document.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.heading}</a>
                </li>
              ))}
            </ol>
          </nav>

          {document.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className={styles.section}
              aria-labelledby={`${section.id}-heading`}
            >
              <h2 id={`${section.id}-heading`}>{section.heading}</h2>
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

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Wordmark size="sm" />
          <nav className={styles.footerLinks} aria-label="Footer">
            <LegalLinks />
          </nav>
        </div>
      </footer>
    </div>
  );
}
