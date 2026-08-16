import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

const ALLOWED_PATHS_WHILE_LOCKED = ['/api/v1/auth/change-password', '/api/v1/auth/logout', '/api/v1/auth/refresh'];

/**
 * Blocks all API use (spec section 9) when the authenticated principal
 * still has a temporary/must-change password, except for the handful of
 * auth routes needed to actually change it.
 *
 * Scoped to `principalType === 'user'` only. A Centre principal's
 * `mustChangePassword` flag defaults to true at onboarding and is set again
 * on every admin-initiated credential reset (see CentresService.resetCredentials)
 * — but there is deliberately no self-service centre change-password
 * endpoint (see AuthService.loginCentre's doc comment), so enforcing this
 * gate for centres would lock every centre out of the platform permanently.
 * Centre credential rotation is admin-managed out-of-band instead.
 */
@Injectable()
export class MustChangePasswordInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedPrincipal | undefined;

    if (
      user?.principalType === 'user' &&
      user.mustChangePassword &&
      !ALLOWED_PATHS_WHILE_LOCKED.includes(request.route?.path ?? request.path)
    ) {
      throw new ForbiddenException('You must change your temporary password before continuing.');
    }

    return next.handle();
  }
}
