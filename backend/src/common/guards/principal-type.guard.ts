import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PRINCIPAL_TYPE_KEY } from '@/common/decorators/principal-type.decorator';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

/**
 * Restricts a route to a specific principal kind ('user' | 'centre' | 'student')
 * — complementary to RolesGuard, which only understands admin 'user' roles.
 * Used for student-facing self-service routes and centre-facing clearance
 * routes where no User role exists. Combines with the global JwtAuthGuard,
 * so the principal is always present when this runs.
 */
@Injectable()
export class PrincipalTypeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string>(PRINCIPAL_TYPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const user = context.switchToHttp().getRequest().user as AuthenticatedPrincipal | undefined;
    if (!user || user.principalType !== required) {
      throw new ForbiddenException(`This action requires a ${required} session.`);
    }
    return true;
  }
}
