import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  AccountDeactivatedException,
  ConsentRequiredException,
  UserNotFoundException,
} from '../exceptions/user.exceptions';

/**
 * Blocks routes that collect body data unless the caller has granted body-data consent.
 * Runs after `JwtAuthGuard`; fails closed with 401 if used without it.
 */
@Injectable()
export class BodyDataConsentGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) throw new UnauthorizedException();

    const row = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { bodyDataConsentAt: true, isActive: true },
    });
    if (!row) throw new UserNotFoundException();
    if (!row.isActive) throw new AccountDeactivatedException();
    if (!row.bodyDataConsentAt) throw new ConsentRequiredException();
    return true;
  }
}
