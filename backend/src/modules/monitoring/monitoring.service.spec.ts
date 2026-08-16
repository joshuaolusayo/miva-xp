import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DeviceStatus, ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AttendanceService } from './attendance.service';
import { MonitoringService } from './monitoring.service';

describe('MonitoringService', () => {
  let service: MonitoringService;
  let prisma: {
    exam: { findMany: jest.Mock; findUnique: jest.Mock };
    examSession: { groupBy: jest.Mock; findMany: jest.Mock };
    centre: { findMany: jest.Mock; findUnique: jest.Mock };
    device: { groupBy: jest.Mock; count: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let attendanceService: { getExamAttendance: jest.Mock };

  beforeEach(async () => {
    prisma = {
      exam: { findMany: jest.fn(), findUnique: jest.fn() },
      examSession: { groupBy: jest.fn(), findMany: jest.fn() },
      centre: { findMany: jest.fn(), findUnique: jest.fn() },
      device: { groupBy: jest.fn(), count: jest.fn() },
      $queryRaw: jest.fn(),
    };
    attendanceService = { getExamAttendance: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MonitoringService,
        { provide: PrismaService, useValue: prisma },
        { provide: AttendanceService, useValue: attendanceService },
      ],
    }).compile();

    service = moduleRef.get(MonitoringService);
  });

  describe('getLiveExams', () => {
    it('returns an empty array when no exams are live', async () => {
      prisma.exam.findMany.mockResolvedValue([]);

      const result = await service.getLiveExams();

      expect(result).toEqual([]);
    });

    it('composes per-exam attendance and device figures', async () => {
      prisma.exam.findMany.mockResolvedValue([
        { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', status: 'LIVE', scheduledStartAt: new Date(), scheduledEndAt: new Date() },
      ]);
      prisma.examSession.groupBy
        .mockResolvedValueOnce([
          { examId: 'exam-1', status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 2 } },
          { examId: 'exam-1', status: ExamSessionStatus.SUBMITTED, _count: { _all: 1 } },
        ])
        .mockResolvedValueOnce([
          { examId: 'exam-1', centreId: 'centre-1', _count: { _all: 2 } },
          { examId: 'exam-1', centreId: 'centre-2', _count: { _all: 1 } },
        ]);
      prisma.$queryRaw.mockResolvedValueOnce([{ examId: 'exam-1', n: 6 }]);
      prisma.device.count
        .mockResolvedValueOnce(4) // in use
        .mockResolvedValueOnce(9); // online

      const result = await service.getLiveExams();

      expect(result).toHaveLength(1);
      const row = result[0];
      expect(row.registered).toBe(6);
      expect(row.started).toBe(3);
      expect(row.inProgress).toBe(2);
      expect(row.submitted).toBe(1);
      expect(row.absent).toBe(3);
      expect(row.activeCentres).toBe(2);
      expect(row.devicesInUse).toBe(4);
      expect(row.onlineDevices).toBe(9);
    });

    it('surfaces any exam with an active writer even if not yet published', async () => {
      prisma.exam.findMany.mockResolvedValue([
        { id: 'exam-2', code: 'MTH102-2026A', name: 'Maths', status: 'SCHEDULED', scheduledStartAt: new Date(), scheduledEndAt: new Date() },
      ]);
      prisma.examSession.groupBy
        .mockResolvedValueOnce([
          { examId: 'exam-2', status: ExamSessionStatus.IN_PROGRESS, _count: { _all: 1 } },
        ])
        .mockResolvedValueOnce([{ examId: 'exam-2', centreId: 'centre-1', _count: { _all: 1 } }]);
      prisma.$queryRaw.mockResolvedValueOnce([{ examId: 'exam-2', n: 1 }]);
      prisma.device.count.mockResolvedValue(0);

      const result = await service.getLiveExams();

      expect(result).toHaveLength(1);
      expect(result[0].exam.status).toBe('SCHEDULED');
      expect(result[0].inProgress).toBe(1);
      expect(prisma.exam.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ examSessions: expect.objectContaining({ some: expect.objectContaining({ status: ExamSessionStatus.IN_PROGRESS }) }) }),
            ]),
          }),
        }),
      );
    });
  });

  describe('getExamMonitoring', () => {
    it('throws when the exam does not exist', async () => {
      prisma.exam.findUnique.mockResolvedValue(null);

      await expect(service.getExamMonitoring('exam-1')).rejects.toThrow(NotFoundException);
    });

    it('embeds attendance, device totals and the live session list', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        code: 'JAMB-2026',
        name: 'JAMB 2026',
        status: 'LIVE',
        scheduledStartAt: new Date(),
        scheduledEndAt: new Date(),
        availabilityMode: 'SELECTED_CENTRES',
      });
      attendanceService.getExamAttendance.mockResolvedValue({
        byCentre: [{ centre: { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos', state: 'Lagos' }, registered: 5, started: 2 }],
      });
      prisma.examSession.findMany.mockResolvedValue([
        {
          id: 'session-1',
          startedAt: new Date(),
          expectedEndAt: new Date(),
          student: { id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ada' },
          centre: { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos' },
          deviceSession: { device: { deviceIdentifier: 'dev-1' } },
        },
      ]);
      prisma.device.count.mockResolvedValueOnce(3).mockResolvedValueOnce(7);

      const result = await service.getExamMonitoring('exam-1');

      expect(result.attendance.byCentre[0].centre!.centreId).toBe('CBT-LAG-00001');
      expect(result.devices).toEqual({ devicesInUse: 3, onlineDevices: 7, available: 4 });
      expect(result.liveSessions).toHaveLength(1);
      expect(result.liveSessions[0].deviceIdentifier).toBe('dev-1');
      expect(result.liveSessions[0].student.studentIdentifier).toBe('MIV/2023/001');
    });
  });

  describe('getCentreMonitoringList', () => {
    it('computes online / in-exam / available per centre and who is writing now', async () => {
      prisma.centre.findMany.mockResolvedValue([
        { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos', state: 'Lagos', city: 'Ikeja', status: 'ACTIVE', declaredCapacity: 10 },
      ]);
      prisma.device.groupBy.mockResolvedValue([
        { centreId: 'centre-1', status: DeviceStatus.ONLINE, _count: { _all: 3 } },
        { centreId: 'centre-1', status: DeviceStatus.IN_EXAMINATION, _count: { _all: 2 } },
        { centreId: 'centre-1', status: DeviceStatus.OFFLINE, _count: { _all: 5 } },
      ]);
      prisma.examSession.groupBy.mockResolvedValue([{ centreId: 'centre-1', _count: { _all: 4 } }]);

      const result = await service.getCentreMonitoringList({});

      expect(result.total).toBe(1);
      const row = result.items[0];
      expect(row.capacity).toBe(10);
      expect(row.online).toBe(5);
      expect(row.inExam).toBe(2);
      expect(row.available).toBe(3);
      expect(row.writingNow).toBe(4);
    });
  });

  describe('getCentreMonitoring', () => {
    it('throws for a missing centre', async () => {
      prisma.centre.findUnique.mockResolvedValue(null);

      await expect(service.getCentreMonitoring('centre-1')).rejects.toThrow(NotFoundException);
    });

    it('returns the live centre dashboard with in-progress sessions', async () => {
      prisma.centre.findUnique.mockResolvedValue({
        id: 'centre-1',
        centreId: 'CBT-LAG-00001',
        name: 'Lagos',
        state: 'Lagos',
        city: 'Ikeja',
        address: '1 Road',
        contactName: 'A',
        contactPhone: '1',
        contactEmail: 'a@b.c',
        declaredCapacity: 10,
        maxConcurrentDevices: 10,
        status: 'ACTIVE',
      });
      prisma.device.groupBy.mockResolvedValue([
        { status: DeviceStatus.ONLINE, _count: { _all: 4 } },
        { status: DeviceStatus.IN_EXAMINATION, _count: { _all: 1 } },
      ]);
      prisma.examSession.findMany.mockResolvedValue([
        {
          id: 'session-1',
          startedAt: new Date(),
          expectedEndAt: new Date(),
          status: ExamSessionStatus.IN_PROGRESS,
          student: { id: 'student-1', studentIdentifier: 'MIV/2023/001', name: 'Ada' },
          exam: { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026' },
          deviceSession: { device: { deviceIdentifier: 'dev-9' } },
        },
      ]);

      const result = await service.getCentreMonitoring('centre-1');

      expect(result.devices).toEqual({ online: 5, inExam: 1, available: 4 });
      expect(result.liveSessions[0].exam.code).toBe('JAMB-2026');
      expect(result.liveSessions[0].deviceIdentifier).toBe('dev-9');
    });
  });

  describe('getLiveSessions', () => {
    it('defaults to in-progress sessions and honours a centre filter', async () => {
      prisma.examSession.findMany.mockResolvedValue([]);

      await service.getLiveSessions({ limit: 50 });

      expect(prisma.examSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ status: ExamSessionStatus.IN_PROGRESS }) }),
      );

      await service.getLiveSessions({ centreId: 'centre-1', limit: 50 });

      const call = prisma.examSession.findMany.mock.calls.at(-1)[0];
      expect(call.where).toEqual({ centreId: 'centre-1', status: ExamSessionStatus.IN_PROGRESS });
    });
  });
});
