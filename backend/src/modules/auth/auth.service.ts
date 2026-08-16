import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Centre, CentreStatus, Student, StudentStatus, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { hashToken, issueCentreTokens, issueStudentTokens, issueUserTokens } from './utils/token-issuer.util';
import type { CentreLoginResult, LoginResult, PublicCentre, PublicStudent, PublicUser, StudentLoginResult } from './utils/token-issuer.util';
import { isStudentLoginResult, isUserLoginResult } from './utils/token-issuer.util';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

// Re-exported so existing `import { LoginResult, isUserLoginResult, ... }
// from './auth.service'`-style imports elsewhere (e.g. AuthController) keep
// working after token issuance moved to utils/token-issuer.util.ts.
export type { PublicUser, PublicCentre, PublicStudent, LoginResult, CentreLoginResult, StudentLoginResult };
export { isUserLoginResult, isStudentLoginResult };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string, ip?: string, userAgent?: string): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });

    // Deliberately vague error for both "no such user" and "wrong password"
    // so login can't be used to enumerate valid admin emails.
    const genericError = 'Invalid email or password.';

    if (!user) throw new UnauthorizedException(genericError);

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`Too many failed attempts. Try again in ${minutesLeft} minute(s).`);
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('This account is not active. Contact a platform administrator.');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      await this.registerFailedAttempt(user);
      throw new UnauthorizedException(genericError);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    return issueUserTokens(this.prisma, this.jwtService, user, ip, userAgent);
  }

  /**
   * Centre-as-principal login (spec sections 9/19/21). Used by the Student
   * Portal's "CBT Centre" entry flow to prove the browser is at an
   * authorised centre before exam access is granted — NOT an admin console
   * login. Deliberately does not block on `mustChangePassword`: forcing a
   * password change from a student-facing screen would let anyone physically
   * present rotate the centre's shared credential. Credential resets are
   * admin-initiated only, from the Management Portal (see
   * CentresService.resetCredentials).
   */
  async loginCentre(centreId: string, password: string, ip?: string, userAgent?: string): Promise<CentreLoginResult> {
    const centre = await this.prisma.centre.findUnique({ where: { centreId: centreId.trim().toUpperCase() } });

    const genericError = 'Invalid Centre ID or password.';

    if (!centre) throw new UnauthorizedException(genericError);

    if (centre.lockedUntil && centre.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil((centre.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`Too many failed attempts. Try again in ${minutesLeft} minute(s).`);
    }

    if (centre.status !== CentreStatus.ACTIVE) {
      throw new ForbiddenException('This centre is not active. Contact your MIVA platform administrator.');
    }

    const passwordMatches = await bcrypt.compare(password, centre.passwordHash);
    if (!passwordMatches) {
      await this.registerCentreFailedAttempt(centre);
      throw new UnauthorizedException(genericError);
    }

    await this.prisma.centre.update({
      where: { id: centre.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });

    return issueCentreTokens(this.prisma, this.jwtService, centre, ip, userAgent);
  }

  async refresh(rawRefreshToken: string | undefined, ip?: string, userAgent?: string): Promise<LoginResult | CentreLoginResult | StudentLoginResult> {
    if (!rawRefreshToken) throw new UnauthorizedException('Session expired. Please log in again.');

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Session expired. Please log in again.');
    }

    // Rotate: revoke the used token before issuing a brand new pair, regardless of principal type.
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });

    if (stored.studentId) {
      const student = await this.prisma.student.findUnique({ where: { id: stored.studentId } });
      if (!student || student.status !== StudentStatus.ACTIVE) {
        throw new UnauthorizedException('Session expired. Please log in again.');
      }
      return issueStudentTokens(this.prisma, this.jwtService, student, ip, userAgent);
    }

    if (stored.centreId) {
      const centre = await this.prisma.centre.findUnique({ where: { id: stored.centreId } });
      if (!centre || centre.status !== CentreStatus.ACTIVE) {
        throw new UnauthorizedException('Session expired. Please log in again.');
      }
      return issueCentreTokens(this.prisma, this.jwtService, centre, ip, userAgent);
    }

    if (stored.userId) {
      const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('Session expired. Please log in again.');
      }
      return issueUserTokens(this.prisma, this.jwtService, user, ip, userAgent);
    }

    throw new UnauthorizedException('Session expired. Please log in again.');
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    await this.prisma.refreshToken
      .updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
  }

  /** Revokes every active refresh token for a user — used on suspension/credential rotation. */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Revokes every active refresh token for a centre — used on credential reset/suspension. */
  async revokeAllCentreSessions(centreId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { centreId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Student-as-principal login (spec section 29 — Phase 5). Students prove
   * who they are with matric number + password; whether they are allowed to
   * write at THIS centre is a separate, centre-mediated check that happens
   * on the exam-access path (ExamAccessService), not here. Mirrors the User
   * lockout semantics; deliberately does NOT block on `mustChangePassword`
   * for the same reason Centre login doesn't — the exam screen has no
   * password-change flow, so gating would strand candidates.
   */
  async loginStudent(studentIdentifier: string, password: string, ip?: string, userAgent?: string): Promise<StudentLoginResult> {
    const student = await this.prisma.student.findUnique({
      where: { studentIdentifier: studentIdentifier.trim().toUpperCase() },
    });

    const genericError = 'Invalid student identifier or password.';

    if (!student) throw new UnauthorizedException(genericError);

    if (student.lockedUntil && student.lockedUntil > new Date()) {
      const minutesLeft = Math.ceil((student.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`Too many failed attempts. Try again in ${minutesLeft} minute(s).`);
    }

    if (student.status !== StudentStatus.ACTIVE) {
      throw new ForbiddenException('This student account is not active. Contact your MIVA platform administrator.');
    }

    const passwordMatches = await bcrypt.compare(password, student.passwordHash);
    if (!passwordMatches) {
      await this.registerStudentFailedAttempt(student);
      throw new UnauthorizedException(genericError);
    }

    await this.prisma.student.update({
      where: { id: student.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    return issueStudentTokens(this.prisma, this.jwtService, student, ip, userAgent);
  }

  /** Revokes every active refresh token for a student — used on suspension/credential rotation. */
  async revokeAllStudentSessions(studentId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { studentId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) throw new UnauthorizedException('Current password is incorrect.');

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    });
    // Force re-authentication everywhere else once the credential changes.
    await this.revokeAllSessions(userId);
  }

  private async registerFailedAttempt(user: User): Promise<void> {
    const failedLoginAttempts = user.failedLoginAttempts + 1;
    const lockedUntil = failedLoginAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts, lockedUntil },
    });

    if (lockedUntil) {
      this.logger.warn(`Account locked after ${failedLoginAttempts} failed attempts: ${user.email}`);
    }
  }

  private async registerCentreFailedAttempt(centre: Centre): Promise<void> {
    const failedLoginAttempts = centre.failedLoginAttempts + 1;
    const lockedUntil = failedLoginAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

    await this.prisma.centre.update({
      where: { id: centre.id },
      data: { failedLoginAttempts, lockedUntil },
    });

    if (lockedUntil) {
      this.logger.warn(`Centre locked after ${failedLoginAttempts} failed login attempts: ${centre.centreId}`);
    }
  }

  private async registerStudentFailedAttempt(student: Student): Promise<void> {
    const failedLoginAttempts = student.failedLoginAttempts + 1;
    const lockedUntil = failedLoginAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;

    await this.prisma.student.update({
      where: { id: student.id },
      data: { failedLoginAttempts, lockedUntil },
    });

    if (lockedUntil) {
      this.logger.warn(`Student locked after ${failedLoginAttempts} failed login attempts: ${student.studentIdentifier}`);
    }
  }
}
