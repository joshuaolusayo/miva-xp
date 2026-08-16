import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AccessTokenPayload, AuthPrincipalResolver } from '@/modules/auth/auth-principal.resolver';
import { AuthenticatedPrincipal } from '@/modules/auth/types/authenticated-principal.type';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly principalResolver: AuthPrincipalResolver) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET as string,
      // Reject tokens signed with anything weaker than HS256 (spec section 52).
      algorithms: ['HS256'],
    });
  }

  /**
   * Delegates to AuthPrincipalResolver, which loads the principal fresh from
   * the DB on every request (rather than trusting the JWT payload) so a
   * role/permission/status change or suspension takes effect immediately
   * instead of waiting for the access token to expire. RealtimeGateway uses
   * the same resolver for WebSocket handshakes.
   */
  async validate(payload: AccessTokenPayload): Promise<AuthenticatedPrincipal> {
    return this.principalResolver.resolve(payload);
  }
}
