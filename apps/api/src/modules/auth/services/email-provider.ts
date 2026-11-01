import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EmailConfig } from '../../../config/email.config';
import { LoggerEmailService, type EmailService } from './email.service';
import { ResendEmailService } from './resend-email.service';

/** Picks the `EMAIL_SERVICE`: Resend when a key is configured, the logging stand-in otherwise (`parseEmailConfig` allows that only outside production). */
export function createEmailService(config: ConfigService): EmailService {
  const logger = new Logger('EmailProvider');
  const email = config.get<EmailConfig>('email');
  if (!email || email.resendApiKey === '') {
    logger.warn('RESEND_API_KEY is not set: emails are written to the log and nothing is sent');
    return new LoggerEmailService();
  }
  logger.log('Emails are sent through Resend');
  return new ResendEmailService(email);
}
