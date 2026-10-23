import type { ArgumentsHost } from '@nestjs/common';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => {
  const scope = { setTag: vi.fn(), setUser: vi.fn() };
  return {
    scope,
    isInitialized: vi.fn(() => true),
    captureException: vi.fn((_e: unknown) => 'event-id'),
    withScope: vi.fn((fn: (s: typeof scope) => void) => fn(scope)),
  };
});
vi.mock('@sentry/nestjs', () => sentry);

import { AllExceptionsFilter } from '../all-exceptions.filter';

interface FakeRes {
  status: ReturnType<typeof vi.fn>;
  json: ReturnType<typeof vi.fn>;
}

function makeHost(
  url = '/api/v1/wardrobe/garments',
  req: Record<string, unknown> = {},
): { host: ArgumentsHost; res: FakeRes } {
  const json = vi.fn();
  const res: FakeRes = { status: vi.fn(() => ({ json })), json };
  const request = { method: 'POST', url, ...req };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => request }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

/** The response with the clock removed, so two runs can be compared. */
function responseOf(res: FakeRes): { status: unknown; body: Record<string, unknown> } {
  const body = res.json.mock.calls[0]?.[0] as { error: Record<string, unknown> };
  return {
    status: res.status.mock.calls[0]?.[0],
    body: { ...body, error: { ...body.error, timestamp: 'T' } },
  };
}

describe('AllExceptionsFilter: what is reported to Sentry', () => {
  const filter = new AllExceptionsFilter();

  beforeEach(() => {
    vi.clearAllMocks();
    sentry.isInitialized.mockReturnValue(true);
  });

  it('reports an unknown error (a bug) and answers 500 INTERNAL_ERROR with a generic message', () => {
    const { host, res } = makeHost();
    const bug = new TypeError("Cannot read properties of undefined (reading 'id')");

    filter.catch(bug, host);

    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(sentry.captureException).toHaveBeenCalledWith(bug);
    expect(responseOf(res)).toEqual({
      status: 500,
      body: {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Internal server error',
          timestamp: 'T',
          path: '/api/v1/wardrobe/garments',
        },
      },
    });
  });

  it.each([
    ['a thrown string', 'boom'],
    ['a thrown plain object', { password: 'x' }],
    ['undefined', undefined],
  ])('reports %s too', (_label, thrown) => {
    filter.catch(thrown, makeHost().host);
    expect(sentry.captureException).toHaveBeenCalledWith(thrown);
  });

  it.each([
    ['500', new InternalServerErrorException('db down')],
    ['503', new ServiceUnavailableException('storage unavailable')],
    ['502', new HttpException('bad gateway', 502)],
  ])('reports an HttpException with status %s', (_label, error) => {
    filter.catch(error, makeHost().host);
    expect(sentry.captureException).toHaveBeenCalledWith(error);
  });

  const zodError = z.object({ name: z.string() }).safeParse({}).error;
  it.each([
    ['400 bad request', new BadRequestException('nope')],
    ['400 validation', new ZodValidationException(zodError)],
    ['401', new UnauthorizedException()],
    ['403', new ForbiddenException()],
    ['404', new NotFoundException()],
    ['409', new ConflictException()],
    ['429', new ThrottlerException()],
    ['418', new HttpException('teapot', 418)],
  ])('does not report a %s: that is the caller, not us', (_label, error) => {
    filter.catch(error, makeHost().host);
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sentry.withScope).not.toHaveBeenCalled();
  });

  it('does not report a failing health probe, which stays a bare body', () => {
    const { host, res } = makeHost('/health/ready');
    filter.catch(new ServiceUnavailableException({ status: 'error' }), host);
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it('tags the event with the request id and the user id, and nothing else', () => {
    const { host } = makeHost('/api/v1/x', { id: 42, user: { id: 'ckv1', email: 'a@b.lk' } });
    filter.catch(new Error('x'), host);
    expect(sentry.scope.setTag.mock.calls).toEqual([['request_id', '42']]);
    expect(sentry.scope.setUser.mock.calls).toEqual([[{ id: 'ckv1' }]]);
  });

  it('adds no request-id tag or user when the request has none', () => {
    filter.catch(new Error('x'), makeHost().host);
    expect(sentry.scope.setTag).not.toHaveBeenCalled();
    expect(sentry.scope.setUser).not.toHaveBeenCalled();
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('does nothing when Sentry is not initialised', () => {
    sentry.isInitialized.mockReturnValue(false);
    filter.catch(new Error('x'), makeHost().host);
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('gives the identical response whether or not reporting works', () => {
    const bug = new Error('same failure');

    const ok = makeHost();
    filter.catch(bug, ok.host);

    sentry.captureException.mockImplementationOnce(() => {
      throw new Error('sentry exploded');
    });
    const broken = makeHost();
    expect(() => filter.catch(bug, broken.host)).not.toThrow();

    expect(sentry.captureException).toHaveBeenCalledTimes(2);
    expect(responseOf(broken.res)).toEqual(responseOf(ok.res));
  });

  it('still answers when withScope itself throws', () => {
    sentry.withScope.mockImplementationOnce(() => {
      throw new Error('scope exploded');
    });
    const { host, res } = makeHost();
    expect(() => filter.catch(new Error('x'), host)).not.toThrow();
    expect(res.status).toHaveBeenCalledWith(500);
  });
});
