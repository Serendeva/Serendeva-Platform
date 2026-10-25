import { Injectable, Logger } from '@nestjs/common';

export const EMAIL_SERVICE = Symbol('EMAIL_SERVICE');

export interface EmailService {
  sendVerificationEmail(to: string, link: string): Promise<void>;
  sendPasswordResetEmail(to: string, link: string): Promise<void>;
  /** "Your password was changed" notice: no link and no secret, so it is safe to send to a mailbox the thief may read. */
  sendPasswordChangedEmail(to: string): Promise<void>;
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
}
