import { Injectable, Logger } from '@nestjs/common';

export const EMAIL_SERVICE = Symbol('EMAIL_SERVICE');

export interface EmailService {
  sendVerificationEmail(to: string, link: string): Promise<void>;
  sendPasswordResetEmail(to: string, link: string): Promise<void>;
  /** "Your password was changed" notice: no link and no secret, so it is safe to send to a mailbox the thief may read. */
  sendPasswordChangedEmail(to: string): Promise<void>;
  /** An operator suspended the account (#315): the reason, the 12-month rule, whom to ask. No link. */
  sendAccountSuspendedEmail(to: string, notice: AccountSuspendedNotice): Promise<void>;
  /** The suspension was lifted and the account works again. No link. */
  sendAccountRestoredEmail(to: string): Promise<void>;
}

export interface AccountSuspendedNotice {
  readonly reason: string;
  /** The privacy contact address, or `null` while the project has none (`PRIVACY_CONTACT_EMAIL`). */
  readonly contact: string | null;
}

/**
 * A send that did not go through. The message is safe to log and to hand to Sentry: it holds the HTTP
 * status and the provider's error name at most, never the address, the link, the key or a response body.
 */
export class EmailDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

/**
 * Development stand-in: logs the link instead of sending it. Chosen only when no `RESEND_API_KEY` is set,
 * which `parseEmailConfig` refuses in production (the log would hold live tokens).
 */
@Injectable()
export class LoggerEmailService implements EmailService {
  private readonly logger = new Logger(LoggerEmailService.name);

  async sendVerificationEmail(to: string, link: string): Promise<void> {
    this.logger.log(`[dev email] verification link for ${to}: ${link}`);
  }

  async sendPasswordResetEmail(to: string, link: string): Promise<void> {
    this.logger.log(`[dev email] password reset link for ${to}: ${link}`);
  }

  async sendPasswordChangedEmail(to: string): Promise<void> {
    this.logger.log(`[dev email] password changed notice for ${to}`);
  }

  async sendAccountSuspendedEmail(to: string, notice: AccountSuspendedNotice): Promise<void> {
    this.logger.log(`[dev email] account suspended notice for ${to}: ${notice.reason}`);
  }

  async sendAccountRestoredEmail(to: string): Promise<void> {
    this.logger.log(`[dev email] account restored notice for ${to}`);
  }
}
