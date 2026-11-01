import { Logger, type ArgumentsHost } from '@nestjs/common';
import {
  ConflictException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter, stackForLog } from '../all-exceptions.filter';
import { JobQueueLimitException } from '../../exceptions/job-queue-limit.exception';
import { EmailAlreadyRegisteredException } from '../../../modules/auth/exceptions/auth.exceptions';

function makeHost(url = '/api/v1/auth/register'): {
  host: ArgumentsHost;
  res: { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
} {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const res = { status, json };
  const req = { method: 'POST', url };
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

  it('tells a rate-limited caller to wait, without naming the throttler class', () => {
    const { host, res } = makeHost();
    filter.catch(new ThrottlerException(), host);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
        }),
      }),
    );
  });

  it('keeps the own wording of a domain 429', () => {
    const { host, res } = makeHost();
    filter.catch(new JobQueueLimitException(), host);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: 'JOB_QUEUE_LIMIT',
          message: new JobQueueLimitException().message,
        }),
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

  describe('payload too large (413)', () => {
    it("labels multer's oversize-file rejection FILE_TOO_LARGE, keeping the 413 status", () => {
      const { host, res } = makeHost('/api/v1/wardrobe/garments');
      filter.catch(new PayloadTooLargeException('File too large'), host);
      expect(res.status).toHaveBeenCalledWith(413);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ code: 'FILE_TOO_LARGE' }) }),
      );
    });

    it('labels any other oversize body PAYLOAD_TOO_LARGE (not INTERNAL_ERROR)', () => {
      const { host, res } = makeHost();
      filter.catch(new PayloadTooLargeException('request entity too large'), host);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.objectContaining({ code: 'PAYLOAD_TOO_LARGE' }) }),
      );
    });
  });

  describe('validation errors', () => {
    const zodError = z
      .object({ garmentIds: z.array(z.string()).min(1), name: z.string().max(5) })
      .safeParse({ garmentIds: [], name: 'way too long and private' }).error;

    it('keeps VALIDATION_ERROR and adds per-field details', () => {
      const { host, res } = makeHost();
      filter.catch(new ZodValidationException(zodError), host);
      const body = res.json.mock.calls[0]?.[0] as { error: Record<string, unknown> };
      expect(res.status).toHaveBeenCalledWith(400);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.details).toEqual([
        { field: 'garmentIds', message: expect.any(String) },
        { field: 'name', message: expect.any(String) },
      ]);
    });

    it('never echoes the submitted values back', () => {
      const { host, res } = makeHost();
      filter.catch(new ZodValidationException(zodError), host);
      expect(JSON.stringify(res.json.mock.calls[0]?.[0])).not.toContain('private');
    });

    it('lists the allowed values for an enum mismatch instead of echoing what was sent', () => {
      const enumError = z
        .object({ season: z.enum(['SPRING', 'SUMMER']) })
        .safeParse({ season: 'MONSOON-SECRET' }).error;
      const { host, res } = makeHost();
      filter.catch(new ZodValidationException(enumError), host);
      const body = res.json.mock.calls[0]?.[0] as {
        error: { details: { field: string; message: string }[] };
      };
      expect(body.error.details).toEqual([
        { field: 'season', message: 'Must be one of: SPRING, SUMMER' },
      ]);
      expect(JSON.stringify(body)).not.toContain('MONSOON-SECRET');
    });

    it('gives other 400s no details', () => {
      const { host, res } = makeHost();
      filter.catch(new ConflictException('x'), host);
      const body = res.json.mock.calls[0]?.[0] as { error: Record<string, unknown> };
      expect(body.error).not.toHaveProperty('details');
    });
  });

  describe('logging a server error', () => {
    it('keeps the OAuth code and state of the request URL out of the log line', () => {
      const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { host } = makeHost(
        '/api/v1/calendar/sync/google/callback?code=SECRET-CODE&state=SECRET-STATE&scope=calendar',
      );

      filter.catch(new Error('boom'), host);

      const logged = error.mock.calls.map((call) => String(call[0])).join('\n');
      expect(logged).toContain('/api/v1/calendar/sync/google/callback');
      expect(logged).toContain('scope=calendar');
      expect(logged).not.toContain('SECRET-CODE');
      expect(logged).not.toContain('SECRET-STATE');
      error.mockRestore();
    });
  });

  describe('health probes', () => {
    const report = { status: 'degraded', checks: { database: true, redis: false } };

    it('answers a failing readiness probe with the bare report, not the error envelope', () => {
      const { host, res } = makeHost('/health/ready');
      filter.catch(new ServiceUnavailableException(report), host);
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith(report);
    });

    it('still wraps a 503 from a normal route in the error envelope', () => {
      const { host, res } = makeHost('/api/v1/avatar/try-on');
      filter.catch(new ServiceUnavailableException('busy'), host);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }),
        }),
      );
    });
  });
});

describe('stackForLog', () => {
  it('keeps the stack of an ordinary error', () => {
    const err = new Error('boom');
    expect(stackForLog(err)).toBe(err.stack);
  });

  it('withholds a Prisma client error message, which quotes the call arguments', () => {
    class PrismaClientValidationError extends Error {
      override name = 'PrismaClientValidationError';
    }
    const err = new PrismaClientValidationError(
      'create({ data: { height: 187.31 } }) Unknown argument',
    );
    const logged = stackForLog(err) ?? '';
    expect(logged).toContain('PrismaClientValidationError');
    expect(logged).toContain('    at ');
    expect(logged).not.toContain('187.31');
  });

  it('keeps the error code of a Prisma request error', () => {
    class PrismaClientKnownRequestError extends Error {
      override name = 'PrismaClientKnownRequestError';
      readonly code = 'P2002';
    }
    expect(
      stackForLog(new PrismaClientKnownRequestError('Unique constraint (email=a@b.c)')),
    ).toContain('(P2002)');
  });

  it('has nothing to log for a thrown non-error', () => {
    expect(stackForLog('just a string')).toBeUndefined();
  });
});
