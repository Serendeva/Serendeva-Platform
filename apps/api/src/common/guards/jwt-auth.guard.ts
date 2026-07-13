import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Protects routes with the JWT access-token strategy (registered by AuthModule, Phase 1). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
