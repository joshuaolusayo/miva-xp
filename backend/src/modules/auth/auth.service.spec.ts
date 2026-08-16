import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { CentreStatus, UserRole, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/prisma/prisma.service';
import { AuthService, isUserLoginResult } from './auth.service';

const baseUser = {
  id: 'user-1',
  name: 'Test Admin',
  email: 'admin@miva.university',
  role: UserRole.SUPER_ADMIN,
  permissions: [] as string[],
  status: UserStatus.ACTIVE,
  mustChangePassword: false,
  failedLoginAttempts: 0,
  lockedUntil: null as Date | null,
  lastLoginAt: null as Date | null,
  createdAt: new Date(),
  updatedAt: new Date(),
  passwordHash: '',
};

const baseCentre = {
  id: 'centre-1',
  centreId: 'CBT-LAG-00001',
  name: 'MIVA CBT Centre Lagos 01',
  organisationName: null as string | null,
  state: 'Lagos',
  city: 'Ikeja',
  address: '1 University Way',
  latitude: null,
  longitude: null,
  contactName: 'Jane Doe',
  contactPhone: '+2348000000000',
  contactEmail: 'jane@example.com',
  declaredCapacity: 100,
  maxConcurrentDevices: 100,
  status: CentreStatus.ACTIVE,
  mustChangePassword: false,
  failedLoginAttempts: 0,
  lockedUntil: null as Date | null,
  createdAt: new Date(),
  updatedAt: new Date(),
  passwordHash: '',
};

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock; findUniqueOrThrow: jest.Mock };
    centre: { findUnique: jest.Mock; update: jest.Mock };
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };

  beforeEach(async () => {
    process.env.JWT_SECRET = 'test-secret';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
    process.env.JWT_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '30d';

    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn(), findUniqueOrThrow: jest.fn() },
      centre: { findUnique: jest.fn(), update: jest.fn() },
      refreshToken: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('signed.jwt.token') } },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('user login', () => {
    it('rejects login for an unknown email without revealing which part was wrong', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.login('nobody@miva.university', 'whatever')).rejects.toThrow(UnauthorizedException);
    });

    it('rejects login while the account is locked out', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, lockedUntil: new Date(Date.now() + 60_000) });
      await expect(service.login(baseUser.email, 'whatever')).rejects.toThrow(ForbiddenException);
    });

    it('rejects login for a suspended account', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, status: UserStatus.SUSPENDED });
      await expect(service.login(baseUser.email, 'whatever')).rejects.toThrow(ForbiddenException);
    });

    it('issues an access + refresh token pair on correct credentials and resets failed attempts', async () => {
      const passwordHash = await bcrypt.hash('CorrectHorse123!', 4);
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, passwordHash, failedLoginAttempts: 2 });
      prisma.user.update.mockResolvedValue(undefined);
      prisma.refreshToken.create.mockResolvedValue(undefined);

      const result = await service.login(baseUser.email, 'CorrectHorse123!', '127.0.0.1', 'jest');

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.user.email).toBe(baseUser.email);
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ failedLoginAttempts: 0, lockedUntil: null }) }),
      );
      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: baseUser.id }) }),
      );
    });

    it('locks the account after 5 failed attempts', async () => {
      const passwordHash = await bcrypt.hash('CorrectHorse123!', 4);
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, passwordHash, failedLoginAttempts: 4 });
      prisma.user.update.mockResolvedValue(undefined);

      await expect(service.login(baseUser.email, 'WrongPassword!')).rejects.toThrow(UnauthorizedException);

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ failedLoginAttempts: 5, lockedUntil: expect.any(Date) }),
        }),
      );
    });
  });

  describe('centre login', () => {
    it('rejects an unknown Centre ID without revealing which part was wrong', async () => {
      prisma.centre.findUnique.mockResolvedValue(null);
      await expect(service.loginCentre('CBT-XXX-99999', 'whatever')).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a suspended/inactive centre', async () => {
      prisma.centre.findUnique.mockResolvedValue({ ...baseCentre, status: CentreStatus.SUSPENDED });
      await expect(service.loginCentre(baseCentre.centreId, 'whatever')).rejects.toThrow(ForbiddenException);
    });

    it('does NOT block login when mustChangePassword is set — a centre login is a presence check, not an admin session', async () => {
      const passwordHash = await bcrypt.hash('TempPass123!', 4);
      prisma.centre.findUnique.mockResolvedValue({ ...baseCentre, passwordHash, mustChangePassword: true });
      prisma.centre.update.mockResolvedValue(undefined);
      prisma.refreshToken.create.mockResolvedValue(undefined);

      const result = await service.loginCentre(baseCentre.centreId, 'TempPass123!');

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.centre.mustChangePassword).toBe(true);
    });

    it('issues a centre-scoped refresh token distinct from a user-scoped one', async () => {
      const passwordHash = await bcrypt.hash('CorrectHorse123!', 4);
      prisma.centre.findUnique.mockResolvedValue({ ...baseCentre, passwordHash });
      prisma.centre.update.mockResolvedValue(undefined);
      prisma.refreshToken.create.mockResolvedValue(undefined);

      await service.loginCentre(baseCentre.centreId, 'CorrectHorse123!', '127.0.0.1', 'jest');

      expect(prisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ centreId: baseCentre.id }) }),
      );
    });

    it('locks the centre after 5 failed attempts', async () => {
      const passwordHash = await bcrypt.hash('CorrectHorse123!', 4);
      prisma.centre.findUnique.mockResolvedValue({ ...baseCentre, passwordHash, failedLoginAttempts: 4 });
      prisma.centre.update.mockResolvedValue(undefined);

      await expect(service.loginCentre(baseCentre.centreId, 'WrongPassword!')).rejects.toThrow(UnauthorizedException);

      expect(prisma.centre.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ failedLoginAttempts: 5, lockedUntil: expect.any(Date) }),
        }),
      );
    });
  });

  describe('refresh', () => {
    it('rejects when no refresh token cookie was sent', async () => {
      await expect(service.refresh(undefined)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects an expired or revoked refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-1',
        userId: 'user-1',
        centreId: null,
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.refresh('raw-token')).rejects.toThrow(UnauthorizedException);
    });

    it('rotates a user refresh token and returns a LoginResult', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-1',
        userId: baseUser.id,
        centreId: null,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.refreshToken.update.mockResolvedValue(undefined);
      prisma.user.findUnique.mockResolvedValue(baseUser);
      prisma.refreshToken.create.mockResolvedValue(undefined);

      const result = await service.refresh('raw-token');

      expect(isUserLoginResult(result)).toBe(true);
      expect(prisma.refreshToken.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'rt-1' }, data: expect.objectContaining({ revokedAt: expect.any(Date) }) }),
      );
    });

    it('rotates a centre refresh token and returns a CentreLoginResult', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-2',
        userId: null,
        centreId: baseCentre.id,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.refreshToken.update.mockResolvedValue(undefined);
      prisma.centre.findUnique.mockResolvedValue(baseCentre);
      prisma.refreshToken.create.mockResolvedValue(undefined);

      const result = await service.refresh('raw-token');

      expect(isUserLoginResult(result)).toBe(false);
      expect('centre' in result && result.centre.id).toBe(baseCentre.id);
    });
  });
});
