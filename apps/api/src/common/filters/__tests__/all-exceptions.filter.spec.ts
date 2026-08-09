import type { ArgumentsHost } from '@nestjs/common';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../all-exceptions.filter';
import { EmailAlreadyRegisteredException } from '../../../modules/auth/exceptions/auth.exceptions';

function makeHost(): {
  host: ArgumentsHost;
  res: { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
} {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const res = { status, json };
  const req = { method: 'POST', url: '/api/v1/auth/register' };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it("uses a domain exception's own code when it implements HasErrorCode", () => {
    const { host, res } = makeHost();
    filter.catch(new EmailAlreadyRegisteredException(), host);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ code: 'USER_EMAIL_EXISTS' }),
      }),
    );
  });

  it('falls back to the generic per-status code for exceptions without one', () => {
    const { host, res } = makeHost();
    filter.catch(new UnauthorizedException('nope'), host);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.objectContaining({ code: 'UNAUTHORIZED' }) }),
    );
  });

  it('does not let an unrelated ConflictException fall back to a domain code', () => {
    const { host, res } = makeHost();
    filter.catch(new ConflictException('unrelated'), host);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.objectContaining({ code: 'CONFLICT' }) }),
    );
  });
});
