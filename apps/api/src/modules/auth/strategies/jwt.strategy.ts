import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Role } from '@serendeva/types';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';

interface AccessPayload {
  readonly sub: string;
  readonly role: Role;
  readonly jti: string;
  readonly type: 'access' | 'refresh';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.accessSecret') ?? '',
    });
  }

  validate(payload: AccessPayload): AuthUser {
    if (payload.type !== 'access') throw new UnauthorizedException('Invalid token type.');
    return { id: payload.sub, role: payload.role };
  }
}
