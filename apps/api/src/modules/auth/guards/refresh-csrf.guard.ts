import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { REFRESH_COOKIE_NAME } from '../utils/refresh-cookie.util';

/**
 * Only web (cookie-driven) requests are CSRF-relevant (SECURITY.md §5.3) — mobile
 * requests send the refresh token in the body and carry no ambient credentials.
 * When the cookie is present, the Origin header must match the configured web origin.
 */
@Injectable()
export class RefreshCsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { cookies?: Record<string, string> }>();
    const hasCookie = Boolean(req.cookies?.[REFRESH_COOKIE_NAME]);
    if (!hasCookie) return true;

    const expectedOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    if (req.headers.origin !== expectedOrigin) {
      throw new ForbiddenException('Origin mismatch.');
    }
    return true;
  }
}
