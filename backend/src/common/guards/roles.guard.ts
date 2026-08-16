import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '@/common/decorators/roles.decorator';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const user = context.switchToHttp().getRequest().user as AuthenticatedPrincipal | undefined;
    if (!user || user.principalType !== 'user' || !user.role) {
      throw new ForbiddenException('This action requires an administrator account.');
    }

    if (user.role === UserRole.SUPER_ADMIN) return true; // implicit full access
    if (requiredRoles.includes(user.role)) return true;

    throw new ForbiddenException('You do not have permission to perform this action.');
  }
}
