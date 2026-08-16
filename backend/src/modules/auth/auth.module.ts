import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthPrincipalResolver } from './auth-principal.resolver';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule,
    // Registered globally so other modules (e.g. a future WebSocketModule)
    // can inject JwtService without re-declaring JwtModule.forRoot().
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      // Explicitly pinned rather than trusting the library default — a
      // downgrade to a weaker algorithm must be an intentional change (spec 52).
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? '15m', algorithm: 'HS256' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthPrincipalResolver, JwtStrategy],
  // AuthPrincipalResolver is also used by RealtimeModule's WebSocket gateway.
  exports: [AuthService, AuthPrincipalResolver],
})
export class AuthModule {}
