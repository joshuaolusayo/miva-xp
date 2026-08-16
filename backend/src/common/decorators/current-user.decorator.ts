import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

/** Pulls the authenticated principal (attached by JwtStrategy) off the request. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthenticatedPrincipal => {
  const request = ctx.switchToHttp().getRequest();
  return request.user;
});
