import { createHash, randomBytes } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { Centre, Student, User } from '@prisma/client';
import { parseDurationMs } from '@/common/utils/duration.util';
import { PrismaService } from '@/prisma/prisma.service';

/**
 * Token issuance + the public-shape projections, split out of AuthService
 * so that service can stay focused on the actual login/lockout/refresh
 * flows. Plain functions taking `prisma`/`jwtService` explicitly (rather
 * than a new injectable class) — AuthService already holds both, so this
 * avoids touching AuthModule's provider wiring or AuthService's
 * constructor signature (and therefore its existing test setup).
 */

export type PublicUser = Pick<User, 'id' | 'name' | 'email' | 'role' | 'permissions' | 'mustChangePassword'>;
export type PublicCentre = Pick<Centre, 'id' | 'centreId' | 'name' | 'state' | 'city' | 'status' | 'mustChangePassword'>;
export type PublicStudent = Pick<Student, 'id' | 'studentIdentifier' | 'name' | 'email' | 'status' | 'mustChangePassword'>;

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: PublicUser;
}

export interface CentreLoginResult {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  centre: PublicCentre;
}

export interface StudentLoginResult {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  student: PublicStudent;
}

/** True for the result shape issued to a User principal. Use to branch on AuthService.refresh()'s return type. */
export function isUserLoginResult(result: LoginResult | CentreLoginResult | StudentLoginResult): result is LoginResult {
  return 'user' in result;
}

/** True for the result shape issued to a Student principal (Phase 5). */
export function isStudentLoginResult(
  result: LoginResult | CentreLoginResult | StudentLoginResult,
): result is StudentLoginResult {
  return 'student' in result;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
    mustChangePassword: user.mustChangePassword,
  };
}

function toPublicCentre(centre: Centre): PublicCentre {
  return {
    id: centre.id,
    centreId: centre.centreId,
    name: centre.name,
    state: centre.state,
    city: centre.city,
    status: centre.status,
    mustChangePassword: centre.mustChangePassword,
  };
}

function toPublicStudent(student: Student): PublicStudent {
  return {
    id: student.id,
    studentIdentifier: student.studentIdentifier,
    name: student.name,
    email: student.email,
    status: student.status,
    mustChangePassword: student.mustChangePassword,
  };
}

export async function issueUserTokens(
  prisma: PrismaService,
  jwtService: JwtService,
  user: User,
  ip?: string,
  userAgent?: string,
): Promise<LoginResult> {
  const accessToken = jwtService.sign(
    { sub: user.id, principalType: 'user' },
    { secret: process.env.JWT_SECRET, expiresIn: process.env.JWT_EXPIRES_IN ?? '15m', algorithm: 'HS256' },
  );

  const rawRefreshToken = randomBytes(48).toString('hex');
  const refreshTokenExpiresAt = new Date(Date.now() + parseDurationMs(process.env.JWT_REFRESH_EXPIRES_IN ?? '30d'));

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: refreshTokenExpiresAt,
      ipAddress: ip,
      userAgent,
    },
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    refreshTokenExpiresAt,
    user: toPublicUser(user),
  };
}

export async function issueCentreTokens(
  prisma: PrismaService,
  jwtService: JwtService,
  centre: Centre,
  ip?: string,
  userAgent?: string,
): Promise<CentreLoginResult> {
  const accessToken = jwtService.sign(
    { sub: centre.id, principalType: 'centre' },
    { secret: process.env.JWT_SECRET, expiresIn: process.env.JWT_EXPIRES_IN ?? '15m', algorithm: 'HS256' },
  );

  const rawRefreshToken = randomBytes(48).toString('hex');
  const refreshTokenExpiresAt = new Date(Date.now() + parseDurationMs(process.env.JWT_REFRESH_EXPIRES_IN ?? '30d'));

  await prisma.refreshToken.create({
    data: {
      centreId: centre.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: refreshTokenExpiresAt,
      ipAddress: ip,
      userAgent,
    },
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    refreshTokenExpiresAt,
    centre: toPublicCentre(centre),
  };
}

export async function issueStudentTokens(
  prisma: PrismaService,
  jwtService: JwtService,
  student: Student,
  ip?: string,
  userAgent?: string,
): Promise<StudentLoginResult> {
  const accessToken = jwtService.sign(
    { sub: student.id, principalType: 'student' },
    { secret: process.env.JWT_SECRET, expiresIn: process.env.JWT_EXPIRES_IN ?? '15m', algorithm: 'HS256' },
  );

  const rawRefreshToken = randomBytes(48).toString('hex');
  const refreshTokenExpiresAt = new Date(Date.now() + parseDurationMs(process.env.JWT_REFRESH_EXPIRES_IN ?? '30d'));

  await prisma.refreshToken.create({
    data: {
      studentId: student.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: refreshTokenExpiresAt,
      ipAddress: ip,
      userAgent,
    },
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    refreshTokenExpiresAt,
    student: toPublicStudent(student),
  };
}
