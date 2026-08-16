import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ReportsService } from './reports.service';
import { AttendanceService } from '@/modules/monitoring/attendance.service';

const now = new Date('2026-01-01T10:00:00Z');
jest.useFakeTimers().setSystemTime(now);

describe('ReportsService', () => {
  let service: ReportsService;
  let prisma: {
    exam: { findUnique: jest.Mock };
    examSession: { groupBy: jest.Mock; findMany: jest.Mock };
    centre: { findMany: jest.Mock };
    deviceSession: { findMany: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let attendance: { getExamAttendance: jest.Mock; getCentreAttendance: jest.Mock };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn() },
      examSession: { groupBy: jest.fn(), findMany: jest.fn() },
      centre: { findMany: jest.fn() },
      deviceSession: { findMany: jest.fn() },
      $queryRaw: jest.fn(),
    };
    attendance = {
      getExamAttendance: jest.fn(),
      getCentreAttendance: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AttendanceService, useValue: attendance },
      ],
    }).compile();

    service = moduleRef.get(ReportsService);
  });

  describe('examSummary', () => {
    it('throws when the exam does not exist', async () => {
      prisma.exam.findUnique.mockResolvedValue(null);
      await expect(service.examSummary('exam-1')).rejects.toThrow(NotFoundException);
    });

    it('aggregates status breakdown, pass/fail performance, and the per-centre rows', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        code: 'MOCK-1',
        name: 'Mock Exam',
        status: 'CLOSED',
        scheduledStartAt: new Date('2026-01-01T09:00:00Z'),
        scheduledEndAt: new Date('2026-01-01T11:00:00Z'),
        passMark: 50,
        maxScore: 100,
      });
      attendance.getExamAttendance.mockResolvedValue({
        registered: 10,
        started: 8,
        inProgress: 0,
        submitted: 5,
        timeExpired: 1,
        absent: 2,
        byCentre: [
          {
            centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos' },
            registered: 10,
            started: 8,
            inProgress: 0,
            submitted: 5,
            timeExpired: 1,
            absent: 2,
          },
        ],
      });
      prisma.examSession.groupBy.mockResolvedValue([
        { status: ExamSessionStatus.SUBMITTED, _count: { _all: 5 } },
        { status: ExamSessionStatus.TIME_EXPIRED, _count: { _all: 1 } },
        { status: ExamSessionStatus.DISCONNECTED, _count: { _all: 1 } },
        { status: ExamSessionStatus.ABANDONED, _count: { _all: 1 } },
      ]);
      prisma.examSession.findMany.mockResolvedValue([
        { score: 70 },
        { score: 40 },
        { score: 55 },
        { score: 60 },
        { score: 80 },
        { score: 30 },
      ]);

      const result = await service.examSummary('exam-1');

      expect(result.summary).toMatchObject({
        registered: 10,
        started: 8,
        submitted: 5,
        timeExpired: 1,
        disconnected: 1,
        abandoned: 1,
        terminated: 0,
        absent: 2,
      });
      expect(result.performance).toEqual({
        scored: 6,
        averageScore: 55.83,
        passMark: 50,
        passed: 4,
        failed: 2,
        passRate: 67,
      });
      expect(result.byCentre[0].centre!.centreId).toBe('CBT-LAG-00001');
    });
  });

  describe('centreAttendance', () => {
    it('delegates to the AttendanceService and reshapes nothing', async () => {
      attendance.getCentreAttendance.mockResolvedValue({
        centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos', city: 'Ikeja' },
        sessions: { total: 8, inProgress: 0, submitted: 5, timeExpired: 1, otherTerminal: 2 },
        byExam: [],
      });
      const result = await service.centreAttendance('c1', 'exam-1');
      expect(attendance.getCentreAttendance).toHaveBeenCalledWith('c1', 'exam-1');
      expect(result.centre.centreId).toBe('CBT-LAG-00001');
    });
  });

  describe('centreUtilisation', () => {
    it('computes peak/average online + in-exam from interval overlaps and utilisation %', async () => {
      prisma.centre.findMany.mockResolvedValue([
        {
          id: 'c1',
          centreId: 'CBT-LAG-00001',
          name: 'Lagos Hub',
          state: 'Lagos',
          city: 'Ikeja',
          status: 'ACTIVE',
          declaredCapacity: 2,
          maxConcurrentDevices: 10,
          _count: { devices: 3 },
        },
      ]);
      // two devices online 00:00-00:30, one more 00:30-01:00 → peak 2
      prisma.deviceSession.findMany.mockResolvedValue([
        { centreId: 'c1', connectedAt: new Date('2026-01-01T00:00:00Z'), disconnectedAt: new Date('2026-01-01T00:30:00Z') },
        { centreId: 'c1', connectedAt: new Date('2026-01-01T00:00:00Z'), disconnectedAt: new Date('2026-01-01T00:30:00Z') },
        { centreId: 'c1', connectedAt: new Date('2026-01-01T00:30:00Z'), disconnectedAt: null },
      ]);
      // one exam session 00:10-00:20
      prisma.examSession.findMany.mockResolvedValue([
        { centreId: 'c1', startedAt: new Date('2026-01-01T00:10:00Z'), endedAt: new Date('2026-01-01T00:20:00Z'), studentId: 's1' },
      ]);

      const { items } = await service.centreUtilisation({ from: new Date('2026-01-01T00:00:00Z'), to: new Date('2026-01-01T01:00:00Z') });

      expect(items).toHaveLength(1);
      const row = items[0];
      expect(row.registeredDevices).toBe(3);
      expect(row.peakOnlineDevices).toBe(2);
      expect(row.peakInExamDevices).toBe(1);
      expect(row.totalSessions).toBe(1);
      expect(row.uniqueStudents).toBe(1);
      expect(row.utilisationPercent).toBe(100); // peak 2 / capacity 2
    });

    it('returns an empty list when no centres match the filter', async () => {
      prisma.centre.findMany.mockResolvedValue([]);
      const { items, total } = await service.centreUtilisation({ state: 'Kano' });
      expect(items).toEqual([]);
      expect(total).toBe(0);
    });
  });

  describe('uniqueStudents', () => {
    it('groups by exam through raw SQL with the requested filters', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { examId: 'e1', code: 'MOCK-1', name: 'Mock Exam', uniqueStudents: 9 },
      ]);
      const result = await service.uniqueStudents({
        by: 'exam',
        examId: 'e1',
        from: new Date('2026-01-01T00:00:00Z'),
        to: new Date('2026-01-02T00:00:00Z'),
      });
      expect(result.by).toBe('exam');
      expect(result.items[0]).toEqual({ key: 'e1', label: 'MOCK-1 — Mock Exam', uniqueStudents: 9 });
    });

    it('supports date grouping and normalises the date label', async () => {
      prisma.$queryRaw.mockResolvedValue([{ date: new Date('2026-01-01T00:00:00Z'), uniqueStudents: 3 }]);
      const result = await service.uniqueStudents({ by: 'date' });
      expect(result.items[0]).toEqual({ key: '2026-01-01', label: '2026-01-01', uniqueStudents: 3 });
    });
  });
});
