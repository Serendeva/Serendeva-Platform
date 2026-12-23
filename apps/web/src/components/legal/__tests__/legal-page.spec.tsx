import {
  ACCOUNT_DELETION_GRACE_DAYS,
  DATA_EXPORT_TTL_DAYS,
  SUSPENSION_RETENTION_DAYS,
} from '@serendeva/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DRAFT_NOTICE,
  LEGAL_PAGE_COPY,
  PRIVACY_NOTICE,
  TERMS_OF_USE,
  type LegalDocument,
} from '@/content/legal';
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

  it('should take its interface words from the copy module', () => {
    expect(html).toContain(LEGAL_PAGE_COPY.updated);
    expect(html).toContain(`aria-label="${LEGAL_PAGE_COPY.contents}"`);
    expect(html).toContain(`>${LEGAL_PAGE_COPY.draftBadge}<`);
  });

  it('should leave the sections as plain sections, not one landmark each', () => {
    expect(html).not.toMatch(/<section[^>]*aria-labelledby/);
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

/** Every sentence of a document, summary included, as one string. */
function textOf(document: LegalDocument): string {
  return [
    document.summary,
    ...document.sections.flatMap((section) => [...section.paragraphs, ...(section.items ?? [])]),
  ].join(' ');
}

describe('the privacy notice text', () => {
  const text = textOf(PRIVACY_NOTICE);

  // These figures are shared constants the API uses, so changing one there fails this test.
  it('should state the deletion grace period the API uses', () => {
    expect(text).toContain(`erased about ${ACCOUNT_DELETION_GRACE_DAYS} days later`);
  });

  it('should state how long the API signs new export links', () => {
    expect(text).toContain(`you can get a new link for ${DATA_EXPORT_TTL_DAYS} days`);
  });

  // These figures live outside shared code (scripts, platform constants, the Sentry plan), so
  // these tests pin the copy only; checking it against the code is the review's job.
  it.each([
    ['left-over body photos go within two days', 'removed within two days'],
    ['backups are kept about 30 days', 'Encrypted database backups: about 30 days'],
    ['an erased account leaves the backups within 35 days', 'for up to 35 days'],
    ['signed links last an hour', 'stop working after one hour'],
    ['error reports last 30 days on the free plan', 'Error reports: 30 days'],
    [
      "the API deletes a scan's photos when it ends (#311)",
      'deletes the scan’s folder when the scan ends',
    ],
    [
      'sign-up and forgot-password record the IP address (#309)',
      'whether at sign-up, on a resend or for a forgotten password',
    ],
  ])('should state that %s', (_claim, phrase) => {
    expect(text).toContain(phrase);
  });

  it('should name every outside service that receives data', () => {
    for (const service of [
      'Cloudflare R2',
      'Resend',
      'Google',
      'Expo',
      'MET Norway',
      'Sentry',
      'Redis hosting',
      'server host',
    ]) {
      expect(text).toContain(service);
    }
  });

  it('should keep the anchor of each section in step with its heading', () => {
    expect(PRIVACY_NOTICE.sections.map((section) => section.id)).toContain('where-data-is-kept');
  });
});

describe('promises the code does not keep (review of PR #302)', () => {
  const both = `${textOf(PRIVACY_NOTICE)} ${textOf(TERMS_OF_USE)}`;

  it.each([
    ['body photos are gone within a day', 'never more than a day'],
    ['no record points to a body photo', 'No record ever points'],
    ["an email link's one-time code is logged", 'carries its one-time code'],
    [
      'only some security events record the IP address',
      'A password change and a re-sent verification email also record',
    ],
    ['the export file is deleted after 7 days', 'the file is deleted soon after'],
    ['the export file is deleted when its links end', 'after that the file is deleted'],
    ['the IP address of a security event can be asked for', 'ask us for those'],
    ['nobody else sees body data', 'Nobody else sees'],
    ['a scan in progress is cancelled', 'a scan in progress is cancelled'],
    ['vendor statistics exist', 'Vendor statistics'],
    ['size advice exists', 'size advice'],
  ])('should not say that %s', (_claim, phrase) => {
    expect(both).not.toContain(phrase);
  });
});

describe('the terms text', () => {
  // The operator suspension command exists since #310; the terms say what it means for the account.
  it('should say that an account can be suspended, and what happens to its data', () => {
    expect(textOf(TERMS_OF_USE)).toContain('The project team can suspend an account');
    expect(textOf(TERMS_OF_USE)).toContain('emails you the reason');
    expect(textOf(TERMS_OF_USE)).toContain(
      'if the suspension is not lifted within 12 months, the account and its data are erased',
    );
  });

  // #315: the API's SUSPENSION_RETENTION_DAYS is 365, which the copy calls 12 months.
  it('should state the suspension retention limit the purge applies', () => {
    expect(SUSPENSION_RETENTION_DAYS).toBe(365);
    expect(textOf(PRIVACY_NOTICE)).toContain('not lifted within 12 months');
    expect(textOf(PRIVACY_NOTICE)).toContain('not the name of the team member who acted');
  });
});
