import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DRAFT_NOTICE, PRIVACY_NOTICE, TERMS_OF_USE, type LegalDocument } from '@/content/legal';
import { LegalLinks } from '../legal-links';
import { LegalPage, formatUpdatedOn } from '../legal-page';

// Server-rendered markup only; the pages in a browser (light, dark, axe) are in e2e/legal.spec.ts.
const DOCUMENTS: readonly (readonly [string, LegalDocument])[] = [
  ['privacy notice', PRIVACY_NOTICE],
  ['terms of use', TERMS_OF_USE],
];

describe.each(DOCUMENTS)('LegalPage with the %s', (_name, document) => {
  const html = renderToStaticMarkup(<LegalPage document={document} />);

  it('should give the page one h1 with the title and an h2 per section', () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(`>${document.title}</h1>`);
    expect(html.match(/<h2[ >]/g)).toHaveLength(document.sections.length);
  });

  it('should say it is a student project draft without a legal review', () => {
    expect(html).toContain('role="note"');
    expect(html).toContain(DRAFT_NOTICE);
  });

  it('should show the last-updated date as words with a machine-readable value', () => {
    expect(html).toContain(`<time dateTime="${document.updatedOn}">`);
    expect(html).toContain(formatUpdatedOn(document.updatedOn));
  });

  it('should link every contents entry to its section', () => {
    for (const section of document.sections) {
      expect(html).toContain(`href="#${section.id}"`);
      expect(html).toContain(`id="${section.id}"`);
    }
  });

  it('should keep section anchors unique and no section empty', () => {
    const ids = document.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of document.sections) {
      expect(section.paragraphs.length + (section.items?.length ?? 0)).toBeGreaterThan(0);
    }
  });
});

describe('formatUpdatedOn', () => {
  it('should format the ISO date in UTC, so no time zone shifts the day', () => {
    expect(formatUpdatedOn('2026-12-22')).toBe('22 December 2026');
    expect(formatUpdatedOn('2026-01-01')).toBe('1 January 2026');
  });
});

describe('LegalLinks', () => {
  it('should link to the privacy notice and the terms', () => {
    const html = renderToStaticMarkup(<LegalLinks />);
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('>Privacy</a>');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('>Terms</a>');
  });
});

describe('the privacy notice text', () => {
  const text = PRIVACY_NOTICE.sections
    .flatMap((section) => [...section.paragraphs, ...(section.items ?? [])])
    .join(' ');

  // DATA_LIFECYCLE.md §1, §3 and §4: the figures the page states must stay the ones the code uses.
  it.each([
    ['body photos are never kept', 'never more than a day'],
    ['the account is erased after the grace period', 'Everything is erased 30 days later'],
    ['an export file is deleted after a week', 'the file is deleted after 7 days'],
    ['backups are kept 30 days', 'Encrypted database backups: 30 days'],
    ['signed links last an hour', 'stop working after one hour'],
  ])('should state that %s', (_claim, phrase) => {
    expect(text).toContain(phrase);
  });
});
