import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AttendanceService } from './attendance.service';

describe('AttendanceService', () => {
  let service: AttendanceService;
  let prisma: {
    exam: { findUnique: jest.Mock; findMany: jest.Mock };
    centre: { findUnique: jest.Mock; findMany: jest.Mock };
    examSession: { groupBy: jest.Mock };
    $queryRaw: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn(), findMany: jest.fn() },
      centre: { findUnique: jest.fn(), findMany: jest.fn() },
      examSession: { groupBy: jest.fn() },
      $queryRaw: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [AttendanceService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(AttendanceService);
  });

  describe('getExamAttendance', () => {
    it('throws when the exam does not exist', async () => {
      prisma.exam.findUnique.mockResolvedValue(null);

      await expect(service.getExamAttendance('exam-1')).rejects.toThrow(NotFoundException);
    });

    it('derives registered (selections UNION sessions), started/absent, and the per-centre breakdown', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        code: 'JAMB-2026',
        name: 'JAMB 2026',
        status: 'LIVE',
        scheduledStartAt: new Date(),
        scheduledEndAt: new Date(),
      });
      prisma.examSession.groupBy
        .mockResolvedValueOnce([
          { status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 3 } },
          { status: ExamSessionStatus.SUBMITTED, _count: { _all: 5 } },
          { status: ExamSessionStatus.TIME_EXPIRED, _count: { _all: 1 } },
        ])
        .mockResolvedValueOnce([
          { centreId: 'centre-1', status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 3 } },
          { centreId: 'centre-1', status: ExamSessionStatus.SUBMITTED, _count: { _all: 2 } },
          { centreId: 'centre-2', status: ExamSessionStatus.SUBMITTED, _count: { _all: 3 } },
        ]);
      prisma.$queryRaw
        .mockResolvedValueOnce([{ centreId: 'centre-1', n: 5 }, { centreId: 'centre-2', n: 4 }])
        .mockResolvedValueOnce([{ n: 11 }]);
      prisma.centre.findMany.mockResolvedValue([
        { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos' },
        { id: 'centre-2', centreId: 'CBT-ABJ-00001', name: 'Abuja Hub', state: 'FCT' },
      ]);

      const result = await service.getExamAttendance('exam-1');

      expect(result.registered).toBe(11);
      expect(result.started).toBe(9);
      expect(result.inProgress).toBe(3);
      expect(result.submitted).toBe(5);
      expect(result.timeExpired).toBe(1);
      expect(result.absent).toBe(2);

      const byCentre = Object.fromEntries(result.byCentre.map((r) => [r.centre!.centreId, r]));
      expect(byCentre['CBT-LAG-00001'].registered).toBe(5);
      expect(byCentre['CBT-LAG-00001'].inProgress).toBe(3);
      expect(byCentre['CBT-LAG-00001'].submitted).toBe(2);
      expect(byCentre['CBT-ABJ-00001'].registered).toBe(4);
      expect(byCentre['CBT-ABJ-00001'].submitted).toBe(3);
    });

    it('never reports a negative absent count', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        code: 'JAMB-2026',
        name: 'JAMB 2026',
        status: 'LIVE',
        scheduledStartAt: new Date(),
        scheduledEndAt: new Date(),
      });
      // A candidate who started without ever making a selection (bypass path).
      prisma.examSession.groupBy.mockResolvedValueOnce([
        { status: ExamSessionStatus.SUBMITTED, _count: { _all: 2 } },
      ]);
      prisma.examSession.groupBy.mockResolvedValueOnce([]);
      prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ n: 1 }]);
      prisma.centre.findMany.mockResolvedValue([]);

      const result = await service.getExamAttendance('exam-1');

      expect(result.registered).toBe(1);
      expect(result.started).toBe(2);
      expect(result.absent).toBe(0);
    });

    it('buckets home-write (centreless) sessions into a remote row', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        code: 'JAMB-2026',
        name: 'JAMB 2026',
        status: 'LIVE',
        scheduledStartAt: new Date(),
        scheduledEndAt: new Date(),
      });
      prisma.examSession.groupBy
        .mockResolvedValueOnce([
          { status: ExamSessionStatus.SUBMITTED, _count: { _all: 2 } },
          { status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 1 } },
        ])
        .mockResolvedValueOnce([
          { centreId: 'centre-1', status: ExamSessionStatus.SUBMITTED, _count: { _all: 1 } },
          { centreId: null, status: ExamSessionStatus.SUBMITTED, _count: { _all: 1 } },
          { centreId: null, status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 1 } },
        ]);
      prisma.$queryRaw.mockResolvedValueOnce([{ centreId: 'centre-1', n: 1 }]).mockResolvedValueOnce([{ n: 3 }]);
      prisma.centre.findMany.mockResolvedValue([
        { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos' },
      ]);

      const result = await service.getExamAttendance('exam-1');

      const remote = result.byCentre.find((r) => r.centre === null);
      expect(remote).toBeDefined();
      expect(remote!.started).toBe(2);
      expect(remote!.inProgress).toBe(1);
      expect(remote!.submitted).toBe(1);
      expect(remote!.absent).toBe(0);
      expect(result.byCentre).toHaveLength(2);
    });
  });

  describe('getCentreAttendance', () => {
    it('throws when the centre does not exist', async () => {
      prisma.centre.findUnique.mockResolvedValue(null);

      await expect(service.getCentreAttendance('centre-1')).rejects.toThrow(NotFoundException);
    });

    it('rolls sessions up into per-exam rows', async () => {
      prisma.centre.findUnique.mockResolvedValue({
        id: 'centre-1',
        centreId: 'CBT-LAG-00001',
        name: 'Lagos Hub',
        state: 'Lagos',
        city: 'Ikeja',
      });
      prisma.examSession.groupBy
        .mockResolvedValueOnce([
          { status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 1 } },
          { status: ExamSessionStatus.SUBMITTED, _count: { _all: 4 } },
        ])
        .mockResolvedValueOnce([
          { examId: 'exam-1', status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 1 } },
          { examId: 'exam-1', status: ExamSessionStatus.SUBMITTED, _count: { _all: 2 } },
          { examId: 'exam-2', status: ExamSessionStatus.SUBMITTED, _count: { _all: 2 } },
        ]);
      prisma.exam.findMany.mockResolvedValue([
        { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', status: 'LIVE' },
        { id: 'exam-2', code: 'NECO-2026', name: 'NECO 2026', status: 'CLOSED' },
      ]);

      const result = await service.getCentreAttendance('centre-1');

      expect(result.sessions.total).toBe(5);
      expect(result.sessions.inProgress).toBe(1);
      expect(result.byExam).toHaveLength(2);
      expect(result.byExam[0].exam!.code).toBe('JAMB-2026');
      expect(result.byExam[0].inProgress).toBe(1);
      expect(result.byExam[1].exam!.code).toBe('NECO-2026');
      expect(result.byExam[1].submitted).toBe(2);
    });
  });
});
