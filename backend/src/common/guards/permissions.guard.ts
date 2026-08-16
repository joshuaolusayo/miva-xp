import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { PERMISSIONS_KEY } from '@/common/decorators/permissions.decorator';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

/**
 * Fine-grained permission check for PLATFORM_ADMIN accounts (spec section 47).
 * SUPER_ADMIN always passes. CENTRE_ADMIN is out of scope for this guard —
 * centre-scoped routes should rely on RolesGuard + explicit centre-ownership
 * checks in the service layer instead.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const user = context.switchToHttp().getRequest().user as AuthenticatedPrincipal | undefined;
    if (!user || user.principalType !== 'user') {
      throw new ForbiddenException('This action requires an administrator account.');
    }

    if (user.role === UserRole.SUPER_ADMIN) return true;
    // CENTRE_ADMIN never holds `permissions` slugs (those are a PLATFORM_ADMIN-only
    // concept — see the class doc comment) — without this, a CENTRE_ADMIN hitting a
    // route shared with PLATFORM_ADMIN (e.g. `GET /centres/:id`) would always be
    // denied here, contradicting RolesGuard's own decision to let them through.
    if (user.role !== UserRole.PLATFORM_ADMIN) return true;

    const granted = new Set(user.permissions ?? []);
    const missing = required.filter((p) => !granted.has(p));
    if (missing.length > 0) {
      throw new ForbiddenException(`Missing required permission(s): ${missing.join(', ')}`);
    }
    return true;
  }
}
