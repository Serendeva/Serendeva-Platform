import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Role } from '@serendeva/types';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../infrastructure/database/prisma.service';

interface AccessPayload {
  readonly sub: string;
  readonly role: Role;
  readonly jti: string;
  readonly type: 'access' | 'refresh';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.accessSecret') ?? '',
    });
  }

  /**
   * Accepts a valid access token only while its account is active. This is what makes deleting an
   * account (DATA_LIFECYCLE.md §4) take effect at once instead of when the 15-minute token expires:
   * a token minted before the request is refused from then on. One primary-key lookup per request.
   */
  async validate(payload: AccessPayload): Promise<AuthUser> {
    if (payload.type !== 'access') throw new UnauthorizedException('Invalid token type.');
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { isActive: true, role: true },
    });
    if (!user?.isActive) throw new UnauthorizedException('Account is not active.');
    // The role comes from the row, not the token: a role change applies at once, not at token expiry.
    return { id: payload.sub, role: user.role as Role };
  }
}
