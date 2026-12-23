import type { EmailConfig } from '../../../config/email.config';
import {
  accountRestoredEmail,
  accountSuspendedEmail,
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from './email-templates';
import type { EmailContent } from './email-templates';
import {
  EmailDeliveryError,
  type AccountRestoredNotice,
  type AccountSuspendedNotice,
  type EmailService,
} from './email.service';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
/** A mail provider that does not answer must not hold a request for long; the caller decides what a failure means. */
const REQUEST_TIMEOUT_MS = 10_000;
/** Resend error names look like `validation_error`; anything else is dropped rather than echoed into a log. */
const SAFE_ERROR_NAME = /^[a-z][a-z_]{0,63}$/;

/**
 * Sends the auth emails through Resend's HTTP API (plain `fetch`: no SDK, no dependency).
 *
 * Errors never carry the recipient, the link, the API key or a response body: those messages reach the
 * logs and Sentry, and the link holds a live token. Only the HTTP status and Resend's error name do.
 * No retries here: the callers either tell the user to ask again (resend, register) or must not wait
 * (forgot-password), and a blind retry could deliver two live links.
 */
export class ResendEmailService implements EmailService {
  constructor(
    private readonly config: EmailConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  sendVerificationEmail(to: string, link: string): Promise<void> {
    return this.send(to, verificationEmail(link));
  }

  sendPasswordResetEmail(to: string, link: string): Promise<void> {
    return this.send(to, passwordResetEmail(link));
  }

  sendPasswordChangedEmail(to: string): Promise<void> {
    return this.send(to, passwordChangedEmail());
  }

  sendAccountSuspendedEmail(to: string, notice: AccountSuspendedNotice): Promise<void> {
    return this.send(to, accountSuspendedEmail(notice));
  }

  sendAccountRestoredEmail(to: string, notice: AccountRestoredNotice): Promise<void> {
    return this.send(to, accountRestoredEmail(notice));
  }

  private async send(to: string, content: EmailContent): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.resendApiKey}`,
          'Content-Type': 'application/json',
          // Resend rejects requests without one.
          'User-Agent': 'serendeva-api',
        },
        body: JSON.stringify({
          from: this.config.from,
          to: [to],
          subject: content.subject,
          html: content.html,
          text: content.text,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      // `err.message` can name the host or a socket error; the error's name (TimeoutError, TypeError) is enough.
      const name = err instanceof Error ? err.name : 'unknown';
      throw new EmailDeliveryError(`Resend request failed (${name})`);
    }

    if (response.ok) {
      await response.body?.cancel().catch(() => undefined); // free the socket; the id Resend returns is not needed
      return;
    }
    throw new EmailDeliveryError(
      `Resend rejected the email: HTTP ${response.status}${await this.errorName(response)}`,
    );
  }

  /** ` (validation_error)` when Resend named the problem in a form safe to log, else nothing. */
  private async errorName(response: Response): Promise<string> {
    try {
      const body: unknown = await response.json();
      if (typeof body === 'object' && body !== null && 'name' in body) {
        const { name } = body;
        if (typeof name === 'string' && SAFE_ERROR_NAME.test(name)) return ` (${name})`;
      }
    } catch {
      // not JSON, or the body failed mid-read: the status alone is the answer
    }
    return '';
  }
}
