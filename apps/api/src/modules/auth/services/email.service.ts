import { Injectable, Logger } from '@nestjs/common';

export const EMAIL_SERVICE = Symbol('EMAIL_SERVICE');

export interface EmailService {
  sendVerificationEmail(to: string, link: string): Promise<void>;
  sendPasswordResetEmail(to: string, link: string): Promise<void>;
  /** "Your password was changed" notice: no link and no secret, so it is safe to send to a mailbox the thief may read. */
  sendPasswordChangedEmail(to: string): Promise<void>;
}

/**
 * Dev-mode stand-in: logs the link instead of sending it. Resend + the
 * `platform` BullMQ `email:send` job (CONTRACTS_AND_EVENTS.md §2) are a
 * separate follow-up PR — swap the DI binding for EMAIL_SERVICE there.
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
