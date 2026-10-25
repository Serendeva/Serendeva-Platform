import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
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
