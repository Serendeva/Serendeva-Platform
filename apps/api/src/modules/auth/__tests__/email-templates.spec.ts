import { describe, expect, it } from 'vitest';
import {
  accountRestoredEmail,
  accountSuspendedEmail,
  escapeHtml,
  formatEmailDate,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from '../services/email-templates';

describe('escapeHtml', () => {
  it('escapes the five characters that can open or close markup', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  it('leaves ordinary text, including accents, alone', () => {
    expect(escapeHtml('Séréndeva 2026')).toBe('Séréndeva 2026');
  });
});

describe('email templates', () => {
  const LINK = 'https://app.serendeva.com/verify-email?email=a%40b.com&token=abc';

  it.each([
    ['verification', verificationEmail],
    ['password reset', passwordResetEmail],
  ])(
    '%s: escapes the ampersands of the link inside href, and keeps the raw link in the text part',
    (_name, build) => {
      const { html, text } = build(LINK);
      expect(html).toContain(
        'href="https://app.serendeva.com/verify-email?email=a%40b.com&amp;token=abc"',
      );
      expect(html).not.toContain('token=abc"&');
      expect(text).toContain(LINK);
    },
  );

  it('cannot be made to break out of the href by a hostile link', () => {
    const { html } = verificationEmail('https://x.test/"><script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
  });

  it.each([verificationEmail(LINK), passwordResetEmail(LINK), passwordChangedEmail()])(
    'is a complete message: subject, HTML document and a non-empty text part ($subject)',
    ({ subject, html, text }) => {
      expect(subject.length).toBeGreaterThan(0);
      expect(html.startsWith('<!doctype html>')).toBe(true);
      expect(html).toContain('<meta charset="utf-8">');
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).not.toContain('<');
    },
  );

  it('states how long each link lives, matching the token lifetimes', () => {
    expect(verificationEmail(LINK).text).toContain('24 hours');
    expect(passwordResetEmail(LINK).text).toContain('30 minutes');
  });

  it('gives the password-changed notice no link at all', () => {
    const { html, text } = passwordChangedEmail();
    expect(html).not.toContain('href=');
    expect(text).not.toMatch(/https?:\/\//);
  });
});

describe('account suspension emails (#315)', () => {
  const contact = 'privacy@serendeva.com';
  const erasureDate = new Date('2027-12-23T10:00:00.000Z');
  const notice = { reason: 'Spam', contact, erasureDate, deletionPending: false };

  it('tells the person why, the date their data would be erased, and whom to ask', () => {
    const email = accountSuspendedEmail({ ...notice, reason: 'Uploaded other people’s photos' });
    expect(email.subject).toBe('Your Séréndeva account is suspended');
    for (const body of [email.text, email.html]) {
      expect(body).toContain('Uploaded other people’s photos');
      expect(body).toContain('erased on or after 23 December 2027');
      expect(body).toContain(contact);
    }
    expect(email.text).toContain('Your data is kept while the account is suspended');
  });

  it('gives the deletion date, not a promise to keep the data, when a deletion is pending', () => {
    const email = accountSuspendedEmail({ ...notice, deletionPending: true });
    expect(email.text).toContain('You had asked for your account to be deleted');
    expect(email.text).toContain('erased on or after 23 December 2027');
    expect(email.text).not.toContain('Your data is kept');
  });

  it('says a contact address is coming when none is set, instead of inventing one', () => {
    const email = accountSuspendedEmail({ ...notice, contact: null });
    expect(email.text).toContain('privacy notice');
    expect(email.text).not.toMatch(/@/);
  });

  it('escapes a reason that holds markup', () => {
    const email = accountSuspendedEmail({ ...notice, reason: '<script>alert(1)</script>' });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('has no link to click in any of the three emails', () => {
    for (const email of [
      accountSuspendedEmail(notice),
      accountRestoredEmail({ wasSuspended: true }),
      accountRestoredEmail({ wasSuspended: false }),
    ]) {
      expect(email.html).not.toContain('<a ');
    }
  });

  it('says the suspension was lifted only when there was one', () => {
    expect(accountRestoredEmail({ wasSuspended: true }).text).toContain('suspension');
    const handOff = accountRestoredEmail({ wasSuspended: false });
    expect(handOff.subject).toBe('Your Séréndeva account is active again');
    expect(handOff.text).not.toContain('suspension');
    expect(handOff.text).toContain('sign in');
  });

  it('writes dates in words, in UTC, so day and month cannot be swapped', () => {
    expect(formatEmailDate(new Date('2027-01-02T23:30:00.000Z'))).toBe('2 January 2027');
  });
});
