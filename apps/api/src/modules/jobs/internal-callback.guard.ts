import * as crypto from 'node:crypto';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const MAX_SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 1024 * 1024;

/** Verifies CONTRACTS_AND_EVENTS.md §4.4's HMAC signature on the worker callback. */
@Injectable()
export class InternalCallbackGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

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

    const secret = this.config.get<string>('app.internalServiceSecret') ?? '';
    const expected = crypto
      .createHmac('sha256', secret)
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
