import { Injectable, UnauthorizedException } from '@nestjs/common';
import { CentreStatus, StudentStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuthenticatedPrincipal, PrincipalType } from './types/authenticated-principal.type';

export interface AccessTokenPayload {
  sub: string;
  principalType: PrincipalType;
}

/**
 * Loads an AuthenticatedPrincipal fresh from the DB for a verified JWT
 * payload — shared by JwtStrategy (HTTP requests) and RealtimeGateway
 * (WebSocket handshakes) so both entry points apply identical suspension/
 * active-status checks instead of drifting apart.
 */
@Injectable()
export class AuthPrincipalResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(payload: AccessTokenPayload): Promise<AuthenticatedPrincipal> {
    if (payload.principalType === 'centre') {
      const centre = await this.prisma.centre.findUnique({ where: { id: payload.sub } });
      if (!centre || centre.status !== CentreStatus.ACTIVE) {
        throw new UnauthorizedException('This centre is no longer active.');
      }
      return {
        sub: centre.id,
        principalType: 'centre',
        mustChangePassword: centre.mustChangePassword,
        centreDbId: centre.id,
        centreCode: centre.centreId,
      };
    }

    if (payload.principalType === 'student') {
      const student = await this.prisma.student.findUnique({ where: { id: payload.sub } });
      if (!student || student.status !== StudentStatus.ACTIVE) {
        throw new UnauthorizedException('Your student account is no longer active.');
      }
      return {
        sub: student.id,
        principalType: 'student',
        mustChangePassword: student.mustChangePassword,
        studentIdentifier: student.studentIdentifier,
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { centreMemberships: { select: { centreId: true } } },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Your account is no longer active.');
    }

    return {
      sub: user.id,
      principalType: 'user',
      email: user.email,
      role: user.role,
      permissions: user.permissions,
      mustChangePassword: user.mustChangePassword,
      scopedCentreIds: user.centreMemberships.map((m: { centreId: string }) => m.centreId),
    };
  }
}
