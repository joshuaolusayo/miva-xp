import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@/prisma/prisma.service';
import { ExamAccessService } from './exam-access.service';

describe('ExamAccessService', () => {
  let service: ExamAccessService;
  let prisma: {
    exam: { findUnique: jest.Mock; findMany: jest.Mock };
    student: { findUnique: jest.Mock };
    examCentre: { findUnique: jest.Mock };
    centre: { findUnique: jest.Mock };
    examSession: { findUnique: jest.Mock };
    examPeriod: { findUnique: jest.Mock; findMany: jest.Mock };
    studentCentreSelection: { findUnique: jest.Mock; upsert: jest.Mock; findMany: jest.Mock };
  };

  const liveExam = {
    id: 'exam-1',
    code: 'JAMB-2026',
    name: 'JAMB 2026',
    status: 'LIVE',
    availabilityMode: 'SELECTED_CENTRES',
    bypassCentreClearance: false,
    periodId: 'period-1',
  };

  const openPeriod = {
    id: 'period-1',
    startsAt: new Date('2026-07-01T00:00:00Z'),
    endsAt: new Date('2099-01-01T00:00:00Z'),
  };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn(), findMany: jest.fn() },
      student: { findUnique: jest.fn() },
      examCentre: { findUnique: jest.fn() },
      centre: { findUnique: jest.fn() },
      examSession: { findUnique: jest.fn() },
      examPeriod: { findUnique: jest.fn(), findMany: jest.fn() },
      studentCentreSelection: { findUnique: jest.fn(), upsert: jest.fn(), findMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [ExamAccessService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(ExamAccessService);
  });

  describe('validateAtCentre', () => {
    it('clears a student whose period selection matches the physical centre', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ centreId: 'centre-1' });

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(prisma.studentCentreSelection.findUnique).toHaveBeenCalledWith({
        where: { studentId_periodId: { studentId: 'student-1', periodId: 'period-1' } },
      });
      expect(result.cleared).toBe(true);
      expect(result.code).toBe('CLEARED');
    });

    it('looks the student up case-insensitively (MIV/2023/001 ≡ miv/2023/001)', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ centreId: 'centre-1' });

      await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'miv/2023/001' }, 'centre-1');

      expect(prisma.student.findUnique).toHaveBeenCalledWith({ where: { studentIdentifier: 'MIV/2023/001' } });
    });

    it('rejects with a specific reason when the student selected a different centre', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ centreId: 'centre-2' });

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(result.cleared).toBe(false);
      expect(result.code).toBe('SELECTION_MISMATCH');
      expect(result.expectedCentreId).toBe('centre-2');
      expect(prisma.centre.findUnique).toHaveBeenCalled();
    });

    it('auto-selects the physical centre while the period is current and no selection exists', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.upsert.mockResolvedValue({ id: 'selection-1' });

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(prisma.studentCentreSelection.upsert).toHaveBeenCalledWith({
        where: { studentId_periodId: { studentId: 'student-1', periodId: 'period-1' } },
        update: { centreId: 'centre-1' },
        create: { studentId: 'student-1', periodId: 'period-1', centreId: 'centre-1' },
      });
      expect(result.cleared).toBe(true);
    });

    it('does NOT auto-select once the period has ended — bounces with SELECTION_MISSING', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue({ ...openPeriod, endsAt: new Date('2020-01-01T00:00:00Z') });
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
      expect(result.code).toBe('SELECTION_MISSING');
    });

    it('does NOT auto-select an exam with no period — bounces with SELECTION_MISSING', async () => {
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, periodId: null });
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(prisma.studentCentreSelection.upsert).not.toHaveBeenCalled();
      expect(result.code).toBe('SELECTION_MISSING');
    });

    it('clears anyone when the platform-wide bypass is on', async () => {
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, bypassCentreClearance: true });
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ade', status: 'ACTIVE' });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
      prisma.examSession.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);

      const result = await service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'MIV/2023/001' }, 'centre-1');

      expect(result.cleared).toBe(true);
    });

    it('404s an unknown student identifier', async () => {
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.student.findUnique.mockResolvedValue(null);

      await expect(service.validateAtCentre({ examId: 'exam-1', studentIdentifier: 'NOPE' }, 'centre-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
