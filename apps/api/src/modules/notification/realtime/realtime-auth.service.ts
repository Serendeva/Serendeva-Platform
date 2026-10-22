import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { WS_AUTH_REFUSED_CODE } from '@serendeva/types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

/** Raised for any refused handshake. The message is deliberately generic: never explain why. */
export class RealtimeUnauthorizedException extends Error {
  /** Socket.io hands `error.data` to the client's `connect_error` handler. */
  readonly data = { code: WS_AUTH_REFUSED_CODE };

  constructor() {
    super('Unauthorized');
  }
}

export interface RealtimeIdentity {
  readonly userId: string;
  /** When the presented token stops being valid; the socket is dropped then so it must re-authenticate. */
  readonly expiresAtMs: number;
}

interface AccessClaims {
  readonly sub?: unknown;
  readonly exp?: unknown;
  readonly type?: unknown;
}

/**
 * Verifies the access token a client presents in `socket.handshake.auth.token`
 * (CONTRACTS_AND_EVENTS.md §5). Same secret and same rules as the HTTP `JwtStrategy`: signature,
 * expiry and `type === 'access'`. The token check itself needs no database; `assertActive` is the
 * second step that makes a deactivated account's still-valid token fail here as it does for REST.
 */
@Injectable()
export class RealtimeAuthService {
  private readonly jwt: JwtService;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.jwt = new JwtService({ secret: config.getOrThrow<string>('jwt.accessSecret') });
  }

  authenticate(handshakeAuth: unknown): RealtimeIdentity {
    const token = this.tokenFrom(handshakeAuth);
    let claims: AccessClaims;
    try {
      claims = this.jwt.verify<AccessClaims>(token, { algorithms: ['HS256'] });
    } catch {
      throw new RealtimeUnauthorizedException();
    }
    if (
      claims.type !== 'access' ||
      typeof claims.sub !== 'string' ||
      claims.sub === '' ||
      typeof claims.exp !== 'number'
    ) {
      throw new RealtimeUnauthorizedException();
    }
    return { userId: claims.sub, expiresAtMs: claims.exp * 1000 };
  }

  /** Refuses an account that is pending deletion or gone (one primary-key lookup, per handshake only). */
  async assertActive(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!user?.isActive) throw new RealtimeUnauthorizedException();
  }

  private tokenFrom(handshakeAuth: unknown): string {
    if (
      typeof handshakeAuth !== 'object' ||
      handshakeAuth === null ||
      Array.isArray(handshakeAuth)
    ) {
      throw new RealtimeUnauthorizedException();
    }
    const { token } = handshakeAuth as { token?: unknown };
    if (typeof token !== 'string' || token === '') throw new RealtimeUnauthorizedException();
    return token;
  }
}
