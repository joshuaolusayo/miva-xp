import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CentreStatus, StudentCentreSelectionSource } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CentreSelectionService } from './centre-selection.service';

describe('CentreSelectionService', () => {
  let service: CentreSelectionService;
  let prisma: {
    studentCentreSelection: {
      upsert: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
    };
    examPeriod: { findUnique: jest.Mock };
    student: { findUnique: jest.Mock };
    centre: { findUnique: jest.Mock };
    studentHomePreference: { findUnique: jest.Mock; upsert: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      studentCentreSelection: { upsert: jest.fn(), findUnique: jest.fn(), findMany: jest.fn() },
      examPeriod: { findUnique: jest.fn() },
      student: { findUnique: jest.fn() },
      centre: { findUnique: jest.fn() },
      studentHomePreference: { findUnique: jest.fn(), upsert: jest.fn() },
      $transaction: jest.fn((arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [CentreSelectionService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(CentreSelectionService);
  });

  const openPeriod = {
    id: 'period-1',
    startsAt: new Date('2026-07-01T00:00:00Z'),
    endsAt: new Date('2026-09-01T00:00:00Z'),
  };
  const closedPeriod = {
    id: 'period-1',
    startsAt: new Date('2026-07-01T00:00:00Z'),
    endsAt: new Date('2026-08-01T00:00:00Z'),
  };
  const activeCentre = { id: 'centre-1', status: CentreStatus.ACTIVE };

  describe('studentSelect', () => {
    it('creates a SELF_SELECTED selection while the period is current', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue(activeCentre);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.upsert.mockResolvedValue({ id: 'sel-1', source: 'SELF_SELECTED' });

      const result = (await service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-1' })) as {
        source: string;
      };

      expect(prisma.studentCentreSelection.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ studentId: 'student-1', centreId: 'centre-1' }),
        }),
      );
      expect(result.source).toBe('SELF_SELECTED');
    });

    it('rejects a selection once the period window has closed', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(closedPeriod);

      await expect(service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
    });

    it('rejects a selection for a period that does not exist', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(null);

      await expect(service.studentSelect('student-1', { periodId: 'nope', centreId: 'centre-1' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('locks the student out once they have already selected (self-change requires an admin)', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue(activeCentre);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({
        id: 'sel-1',
        source: StudentCentreSelectionSource.SELF_SELECTED,
      });

      await expect(service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-2' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
    });

    it('locks the student out of admin-assigned selections', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue(activeCentre);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({
        id: 'sel-1',
        source: StudentCentreSelectionSource.ADMIN_REASSIGNED,
      });

      await expect(service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-2' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
    });

    it('rejects a centre selection when the student already declared write-from-home', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue(activeCentre);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue({ id: 'home-1' });

      await expect(service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
    });

    it('rejects selecting an inactive centre', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-2', status: CentreStatus.SUSPENDED });

      await expect(service.studentSelect('student-1', { periodId: 'period-1', centreId: 'centre-2' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('adminReassign', () => {
    it('writes an ADMIN_REASSIGNED selection with a reason', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.centre.findUnique.mockResolvedValue(activeCentre);
      prisma.studentCentreSelection.upsert.mockResolvedValue({ id: 'sel-1', source: 'ADMIN_REASSIGNED' });

      const result = (await service.adminReassign('student-1', {
        periodId: 'period-1',
        centreId: 'centre-1',
        reason: 'Student requested a move to Lagos.',
      })) as { source: string };

      expect(prisma.studentCentreSelection.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ source: 'ADMIN_REASSIGNED', reassignedReason: 'Student requested a move to Lagos.' }),
        }),
      );
      expect(result.source).toBe('ADMIN_REASSIGNED');
    });

    it('404s for an unknown student', async () => {
      prisma.student.findUnique.mockResolvedValue(null);

      await expect(
        service.adminReassign('nope', { periodId: 'period-1', centreId: 'centre-1', reason: 'A valid reason here' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getSelectionForPeriod', () => {
    it('returns the selection with the window state', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ id: 'sel-1', centreId: 'centre-1' });
      prisma.studentHomePreference.findUnique.mockResolvedValue(null);

      const result = await service.getSelectionForPeriod('student-1', 'period-1');

      expect(result).toMatchObject({
        periodId: 'period-1',
        windowOpen: true,
        selection: { id: 'sel-1' },
        mode: 'CENTRE',
      });
    });

    it('resolves mode HOME when only a home preference exists', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue({ id: 'home-1', note: 'Power outage risk' });

      const result = await service.getSelectionForPeriod('student-1', 'period-1');

      expect(result).toMatchObject({ selection: null, homePreference: { id: 'home-1' }, mode: 'HOME' });
    });

    it('resolves mode UNDECIDED with neither a selection nor a home preference', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue(null);

      const result = await service.getSelectionForPeriod('student-1', 'period-1');

      expect(result).toMatchObject({ selection: null, homePreference: null, mode: 'UNDECIDED' });
    });

    it('404s when the period is gone', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(null);

      await expect(service.getSelectionForPeriod('student-1', 'nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('declareHome', () => {
    it('records a HOME preference while the period is current', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.upsert.mockResolvedValue({ id: 'home-1', note: 'Writing from home' });

      const result = await service.declareHome('student-1', { periodId: 'period-1', note: 'Writing from home' });

      expect(prisma.studentHomePreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ studentId: 'student-1', periodId: 'period-1', note: 'Writing from home' }),
        }),
      );
      expect(result).toMatchObject({ id: 'home-1' });
    });

    it('rejects a home declaration once the period window has closed', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(closedPeriod);

      await expect(service.declareHome('student-1', { periodId: 'period-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.studentHomePreference.upsert).not.toHaveBeenCalled();
    });

    it('rejects a home declaration when the student already chose a centre', async () => {
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ id: 'sel-1', centreId: 'centre-1' });

      await expect(service.declareHome('student-1', { periodId: 'period-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.studentHomePreference.upsert).not.toHaveBeenCalled();
    });
  });
});
