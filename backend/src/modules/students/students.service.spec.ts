import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@/prisma/prisma.service';
import { StudentsService } from './students.service';

describe('StudentsService', () => {
  let service: StudentsService;
  let prisma: {
    student: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock; findMany: jest.Mock; count: jest.Mock };
    $transaction: jest.Mock;
    refreshToken: { updateMany: jest.Mock };
  };

  beforeEach(async () => {
    delete process.env.STUDENT_DEFAULT_PASSWORD; // random temp passwords unless a test opts in
    prisma = {
      student: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), findMany: jest.fn(), count: jest.fn() },
      $transaction: jest.fn((arg: unknown) => {
        if (typeof arg === 'function') return (arg as (tx: unknown) => unknown)(prisma);
        return Promise.all(arg as Promise<unknown>[]);
      }),
      refreshToken: { updateMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [StudentsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(StudentsService);
  });

  describe('create', () => {
    it('normalises the student identifier to uppercase and issues a temporary password', async () => {
      prisma.student.findUnique.mockResolvedValue(null);
      prisma.student.create.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001' });

      const { student, temporaryPassword } = await service.create({
        studentIdentifier: 'miv/2023/001',
        name: 'Ade Okafor',
      });

      expect(prisma.student.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ studentIdentifier: 'MIV/2023/001', mustChangePassword: true }),
        }),
      );
      expect(temporaryPassword).toBeTruthy();
      expect(temporaryPassword.length).toBeGreaterThanOrEqual(8);
      expect((student as { id: string }).id).toBe('student-1');
    });

    it('rejects a duplicate student identifier', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'existing', studentIdentifier: 'MIV/2023/001' });

      await expect(
        service.create({ studentIdentifier: 'MIV/2023/001', name: 'Ade Okafor' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('shared default password (STUDENT_DEFAULT_PASSWORD)', () => {
    afterEach(() => {
      delete process.env.STUDENT_DEFAULT_PASSWORD;
    });

    it('uses it for new students and does not force a password change', async () => {
      process.env.STUDENT_DEFAULT_PASSWORD = 'DemoPass123!';
      prisma.student.findUnique.mockResolvedValue(null);
      prisma.student.create.mockResolvedValue({ id: 'student-1' });

      const { temporaryPassword } = await service.create({ studentIdentifier: 'MIV/2024/003', name: 'Ade' });

      expect(temporaryPassword).toBe('DemoPass123!');
      expect(prisma.student.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ mustChangePassword: false }) }),
      );
    });

    it('uses it when resetting credentials too', async () => {
      process.env.STUDENT_DEFAULT_PASSWORD = 'DemoPass123!';
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1' });
      prisma.student.update.mockResolvedValue({ id: 'student-1' });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      const { temporaryPassword } = await service.resetCredentials('student-1');

      expect(temporaryPassword).toBe('DemoPass123!');
    });
  });

  describe('findById', () => {
    it('404s an unknown student', async () => {
      prisma.student.findUnique.mockResolvedValue(null);
      await expect(service.findById('nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('resetCredentials', () => {
    it('rotates the hash, revokes live sessions, and returns a fresh temporary password', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1' });
      prisma.student.update.mockResolvedValue({ id: 'student-1', mustChangePassword: true });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      const { temporaryPassword } = await service.resetCredentials('student-1');

      expect(temporaryPassword).toBeTruthy();
      expect(prisma.student.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ mustChangePassword: true }) }),
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ studentId: 'student-1', revokedAt: null }) }),
      );
    });
  });

  describe('importMany', () => {
    it('skips existing students and reports per-row errors for the rest', async () => {
      prisma.student.findUnique
        .mockResolvedValueOnce(null) // new student — import
        .mockResolvedValueOnce({ id: 'existing' }) // duplicate — skip
        .mockResolvedValueOnce(null); // new student but create fails
      prisma.student.create
        .mockResolvedValueOnce({ id: 'student-1' })
        .mockRejectedValueOnce(new Error('boom'));

      const result = await service.importMany({
        students: [
          { studentIdentifier: 'MIV/2023/001', name: 'A' },
          { studentIdentifier: 'MIV/2023/002', name: 'B' },
          { studentIdentifier: 'MIV/2023/003', name: 'C' },
        ],
      });

      expect(result.imported).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toBe('boom');
    });
  });
});
