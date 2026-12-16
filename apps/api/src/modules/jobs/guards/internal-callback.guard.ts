import * as crypto from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { requireConfig } from '../../../infrastructure/storage/storage.service';

const MAX_SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 1024 * 1024;
/** Same floor as the JWT signing secrets (`jwt.config.ts`); applied in production only. */
const MIN_PRODUCTION_SECRET_LENGTH = 32;

/**
 * Verifies CONTRACTS_AND_EVENTS.md §4.4's HMAC signature on the worker callback.
 *
 * This is the ONLY auth on a state-mutating internal route -- an unset/blank
 * `INTERNAL_SERVICE_SECRET` must never silently become an empty-string HMAC key
 * (a publicly-documented construction anyone could forge against). `requireConfig`
 * throws at construction (Nest DI instantiates this guard at boot), matching the
 * existing fail-loud precedent in `storage.service.ts`. In production a secret shorter than
 * 32 characters also fails at start: one captured signature would let someone guess a short key offline.
 * The error names the variable, never its value.
 */
@Injectable()
export class InternalCallbackGuard implements CanActivate {
  private readonly secret: string;

  constructor(config: ConfigService) {
    this.secret = requireConfig(config, 'app.internalServiceSecret');
    if (
      config.get<string>('app.env') === 'production' &&
      this.secret.length < MIN_PRODUCTION_SECRET_LENGTH
    ) {
      throw new Error(
        `INTERNAL_SERVICE_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
      );
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
    const signature = req.headers['x-serendeva-signature'];
    const timestamp = req.headers['x-serendeva-timestamp'];

    if (typeof signature !== 'string' || typeof timestamp !== 'string') {
      throw new ForbiddenException('Missing signature or timestamp header.');
    }

    const rawBody = req.rawBody ?? Buffer.alloc(0);
    if (rawBody.length > MAX_BODY_BYTES) {
      throw new ForbiddenException('Request body too large.');
    }

    const skew = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
    if (!Number.isFinite(skew) || skew > MAX_SKEW_SECONDS) {
      throw new ForbiddenException('Timestamp outside the allowed window.');
    }

    const expected = crypto
      .createHmac('sha256', this.secret)
      .update(`${timestamp}.${rawBody.toString()}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const actualBuf = Buffer.from(signature, 'hex');
    if (
      expectedBuf.length !== actualBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new ForbiddenException('Signature mismatch.');
    }

    return true;
  }
}
