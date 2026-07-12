import { SetMetadata } from '@nestjs/common';
import type { Role } from '@serendeva/types';

export const ROLES_KEY = 'roles';

/** Restrict a route/controller to the given roles (enforced by RolesGuard). */
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
