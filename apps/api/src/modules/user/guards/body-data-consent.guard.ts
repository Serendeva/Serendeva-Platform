import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  AccountDeactivatedException,
  ConsentRequiredException,
  UserNotFoundException,
} from '../exceptions/user.exceptions';

/** Blocks routes that collect body data unless the caller has granted body-data consent. Use after JwtAuthGuard. */
@Injectable()
export class BodyDataConsentGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ user: AuthUser }>();
    const row = await this.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { bodyDataConsentAt: true, isActive: true },
    });
    if (!row) throw new UserNotFoundException();
    if (!row.isActive) throw new AccountDeactivatedException();
    if (!row.bodyDataConsentAt) throw new ConsentRequiredException();
    return true;
  }
}
