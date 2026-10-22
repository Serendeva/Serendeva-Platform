import { JwtService } from '@nestjs/jwt';
import { WS_AUTH_REFUSED_CODE } from '@serendeva/types';
import { describe, expect, it, vi } from 'vitest';
import { RealtimeAuthService, RealtimeUnauthorizedException } from '../realtime-auth.service';

const ACCESS_SECRET = 'test-access-secret';
const jwt = new JwtService({ secret: ACCESS_SECRET });
const other = new JwtService({ secret: 'some-other-secret' });

const lookup = vi.fn(async (): Promise<{ isActive: boolean } | null> => ({ isActive: true }));
const prisma = { user: { findUnique: lookup } };
const service = new RealtimeAuthService(
  { getOrThrow: () => ACCESS_SECRET } as never,
  prisma as never,
);

const access = (claims: Record<string, unknown> = {}, expiresIn: number | string = 900) =>
  jwt.sign(
    { sub: 'u_1', role: 'CONSUMER', jti: 'j', type: 'access', ...claims },
    { expiresIn: expiresIn as number },
  );

describe('RealtimeAuthService.authenticate', () => {
  it('accepts a valid access token and reports who it is and when it expires', () => {
    const before = Date.now();
    const result = service.authenticate({ token: access() });
    expect(result.userId).toBe('u_1');
    expect(result.expiresAtMs).toBeGreaterThan(before + 800_000);
    expect(result.expiresAtMs).toBeLessThanOrEqual(before + 901_000);
  });

  it.each([
    ['no auth object at all', undefined],
    ['a null auth object', null],
    ['a string instead of an object', 'token'],
    ['an array', ['token']],
    ['an auth object without a token', {}],
    ['an empty token', { token: '' }],
    ['a non-string token', { token: 12345 }],
    ['garbage', { token: 'not.a.jwt' }],
  ])('refuses %s', (_label, auth) => {
    expect(() => service.authenticate(auth)).toThrow(RealtimeUnauthorizedException);
  });

  it('refuses a token signed with a different secret', () => {
    const forged = other.sign({ sub: 'u_1', type: 'access' }, { expiresIn: 900 });
    expect(() => service.authenticate({ token: forged })).toThrow(RealtimeUnauthorizedException);
  });

  it('refuses an expired token', () => {
    const expired = jwt.sign(
      { sub: 'u_1', type: 'access', iat: Math.floor(Date.now() / 1000) - 120 },
      { expiresIn: 60 },
    );
    expect(() => service.authenticate({ token: expired })).toThrow(RealtimeUnauthorizedException);
  });

  it('refuses a refresh token even though it is validly signed', () => {
    expect(() => service.authenticate({ token: access({ type: 'refresh' }) })).toThrow(
      RealtimeUnauthorizedException,
    );
  });

  it('refuses a token without a subject', () => {
    const noSub = jwt.sign({ type: 'access' }, { expiresIn: 900 });
    expect(() => service.authenticate({ token: noSub })).toThrow(RealtimeUnauthorizedException);
  });

  it('refuses a token with no expiry (it could never be re-authenticated)', () => {
    const noExp = jwt.sign({ sub: 'u_1', type: 'access' });
    expect(() => service.authenticate({ token: noExp })).toThrow(RealtimeUnauthorizedException);
  });

  it('refuses an unsigned (alg: none) token', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({ sub: 'u_1', type: 'access', exp: Math.floor(Date.now() / 1000) + 900 }),
    ).toString('base64url');
    expect(() => service.authenticate({ token: `${header}.${body}.` })).toThrow(
      RealtimeUnauthorizedException,
    );
  });
});

describe('RealtimeUnauthorizedException', () => {
  it('carries the 4401 code clients look for, with a generic message', () => {
    const error = new RealtimeUnauthorizedException();
    expect(error.message).toBe('Unauthorized');
    expect(error.data).toEqual({ code: WS_AUTH_REFUSED_CODE });
  });

  it('never explains WHY a token was refused (no oracle for attackers)', () => {
    expect(() => service.authenticate({ token: 'garbage' })).toThrow('Unauthorized');
  });
});

describe('RealtimeAuthService.assertActive', () => {
  it('lets an active account connect', async () => {
    lookup.mockResolvedValueOnce({ isActive: true });
    await expect(service.assertActive('u_1')).resolves.toBeUndefined();
    expect(lookup).toHaveBeenCalledWith({ where: { id: 'u_1' }, select: { isActive: true } });
  });

  it('refuses an account pending deletion, as the REST API does', async () => {
    lookup.mockResolvedValueOnce({ isActive: false });
    await expect(service.assertActive('u_1')).rejects.toBeInstanceOf(RealtimeUnauthorizedException);
  });

  it('refuses an account that no longer exists', async () => {
    lookup.mockResolvedValueOnce(null);
    await expect(service.assertActive('u_1')).rejects.toBeInstanceOf(RealtimeUnauthorizedException);
  });
});
