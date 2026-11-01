import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  AccountDeactivatedException,
  EmailNotVerifiedException,
  UserNotFoundException,
} from '../exceptions/user.exceptions';

/**
 * Blocks routes that need a verified email (API_DESIGN.md `EMAIL_NOT_VERIFIED`). Reads the row, not
 * the JWT: a token minted before the user verified would otherwise stay "unverified" until it expires.
 * Runs after `JwtAuthGuard`; fails closed with 401 if used without it.
 */
@Injectable()
export class EmailVerifiedGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) throw new UnauthorizedException();

    const row = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { isVerified: true, isActive: true },
    });
    if (!row) throw new UserNotFoundException();
    if (!row.isActive) throw new AccountDeactivatedException();
    if (!row.isVerified) throw new EmailNotVerifiedException();
    return true;
  }
}
