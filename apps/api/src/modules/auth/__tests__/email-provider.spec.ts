import { describe, expect, it } from 'vitest';
import { createEmailService } from '../services/email-provider';
import { LoggerEmailService } from '../services/email.service';
import { ResendEmailService } from '../services/resend-email.service';

const configWith = (email: unknown) => ({
  get: (key: string) => (key === 'email' ? email : undefined),
});

describe('createEmailService', () => {
  it('uses Resend when a key is configured', () => {
    const service = createEmailService(
      configWith({ resendApiKey: 're_key', from: 'no-reply@serendeva.com' }) as never,
    );
    expect(service).toBeInstanceOf(ResendEmailService);
  });

  it.each([
    ['an empty key', { resendApiKey: '', from: '' }],
    ['no email config at all', undefined],
  ])('falls back to the logging stand-in with %s', (_label, email) => {
    expect(createEmailService(configWith(email) as never)).toBeInstanceOf(LoggerEmailService);
  });
});
