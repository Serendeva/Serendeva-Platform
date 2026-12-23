export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Everything that ends up in the markup goes through this, so a link can never break out of its attribute. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

interface Layout {
  subject: string;
  heading: string;
  paragraphs: readonly string[];
  action?: { label: string; link: string };
  footnote: string;
}

/** One plain, table-free layout for every message: it renders the same in every mail client and in dark mode. */
function render({ subject, heading, paragraphs, action, footnote }: Layout): EmailContent {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join('');
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.link)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#1a1a1a;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(action.label)}</a></p>` +
      `<p style="margin:0 0 16px;color:#666666;font-size:13px">If the button does not work, paste this address into your browser:<br>${escapeHtml(action.link)}</p>`
    : '';
  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="margin:0;padding:24px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a1a1a">` +
    `<h1 style="margin:0 0 24px;font-size:22px">${escapeHtml(heading)}</h1>${body}${button}` +
    `<p style="margin:24px 0 0;color:#666666;font-size:13px">${escapeHtml(footnote)}</p></body></html>`;

  const text = [
    heading,
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...(action ? [`${action.label}: ${action.link}`, ''] : []),
    footnote,
  ].join('\n');
  return { subject, html, text };
}

export function verificationEmail(link: string): EmailContent {
  return render({
    subject: 'Confirm your Séréndeva email address',
    heading: 'Confirm your email address',
    paragraphs: [
      'Welcome to Séréndeva. Confirm your email address to finish setting up your account.',
    ],
    action: { label: 'Confirm email address', link },
    footnote:
      'The link works for 24 hours. If you did not create an account, you can ignore this message.',
  });
}

export function passwordResetEmail(link: string): EmailContent {
  return render({
    subject: 'Reset your Séréndeva password',
    heading: 'Reset your password',
    paragraphs: ['We received a request to reset the password of your Séréndeva account.'],
    action: { label: 'Choose a new password', link },
    footnote:
      'The link works for 30 minutes. If you did not ask for this, ignore this message: your password stays as it is.',
  });
}

/** No link on purpose: this goes to a mailbox an attacker may be reading, so it must not hand them anything to click. */
export function passwordChangedEmail(): EmailContent {
  return render({
    subject: 'Your Séréndeva password was changed',
    heading: 'Your password was changed',
    paragraphs: [
      'The password of your Séréndeva account was just changed, and you were signed out on your other devices.',
      'If this was you, there is nothing more to do. If it was not, open the app and use "Forgot password" to take your account back.',
    ],
    footnote: 'This message was sent automatically; replies are not read.',
  });
}

/** "23 December 2027": the date in words, in UTC, so no reader mistakes the day for the month. */
export function formatEmailDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * The notice an operator's suspension sends (#315, SECURITY.md §2.5): the reason, the date the account
 * would be erased, and whom to ask. No link: nothing to sign in to, and nothing an attacker could reuse.
 */
export function accountSuspendedEmail({
  reason,
  contact,
  erasureDate,
  deletionPending,
}: {
  reason: string;
  contact: string | null;
  erasureDate: Date;
  deletionPending: boolean;
}): EmailContent {
  const when = formatEmailDate(erasureDate);
  return render({
    subject: 'Your Séréndeva account is suspended',
    heading: 'Your account is suspended',
    paragraphs: [
      'Your Séréndeva account has been suspended, so you cannot sign in, and you were signed out everywhere.',
      `Reason: ${reason}`,
      deletionPending
        ? `You had asked for your account to be deleted, and that deletion still goes ahead: the account and its data are erased on or after ${when}.`
        : `Your data is kept while the account is suspended. If the suspension is not lifted, the account and its data are erased on or after ${when}.`,
      contact
        ? `To ask about this decision, or for a copy or the deletion of your data, write to ${contact}.`
        : 'A contact address for questions about this decision and about your data will be published in the privacy notice.',
    ],
    footnote: 'This message was sent automatically; replies are not read.',
  });
}

/** Sent when an operator switches the account back on (not when a pending deletion keeps it off). */
export function accountRestoredEmail({ wasSuspended }: { wasSuspended: boolean }): EmailContent {
  return render({
    subject: 'Your Séréndeva account is active again',
    heading: 'Your account is active again',
    paragraphs: [
      wasSuspended
        ? 'The suspension of your Séréndeva account has been lifted. You can sign in again; each device asks you to sign in afresh.'
        : 'Your Séréndeva account has been switched back on. You can sign in again; each device asks you to sign in afresh.',
    ],
    footnote: 'This message was sent automatically; replies are not read.',
  });
}
