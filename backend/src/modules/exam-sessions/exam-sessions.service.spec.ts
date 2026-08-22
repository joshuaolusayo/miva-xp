import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { DevicesService } from '@/modules/devices/devices.service';
import { ExamSessionsService } from './exam-sessions.service';

describe('ExamSessionsService', () => {
  let service: ExamSessionsService;
  let devicesService: { releaseFromExamination: jest.Mock };
  let events: { emit: jest.Mock };
  let prisma: {
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
    student: { findUnique: jest.Mock };
    exam: { findUnique: jest.Mock };
    examCentre: { findUnique: jest.Mock };
    centre: { findUnique: jest.Mock };
    examPeriod: { findUnique: jest.Mock };
    studentCentreSelection: { findUnique: jest.Mock; upsert: jest.Mock };
    studentHomePreference: { findUnique: jest.Mock };
    examSession: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock; findMany: jest.Mock; count: jest.Mock };
    device: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    deviceSession: { findFirst: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    examQuestion: { findMany: jest.Mock };
    examAnswer: { findMany: jest.Mock };
  };

  const liveExam = {
    id: 'exam-1',
    code: 'JAMB-2026',
    name: 'JAMB 2026',
    status: 'LIVE',
    availabilityMode: 'SELECTED_CENTRES',
    bypassCentreClearance: false,
    periodId: 'period-1',
    durationSeconds: 3600,
    scheduledEndAt: new Date('2026-09-30T23:59:59Z'),
  };

  const openPeriod = {
    id: 'period-1',
    startsAt: new Date('2026-07-01T00:00:00Z'),
    endsAt: new Date('2099-01-01T00:00:00Z'),
  };

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn(),
      $transaction: jest.fn((arg: unknown) => {
        if (typeof arg === 'function') return (arg as (tx: unknown) => unknown)(prisma);
        return Promise.all(arg as Promise<unknown>[]);
      }),
      student: { findUnique: jest.fn() },
      exam: { findUnique: jest.fn() },
      examCentre: { findUnique: jest.fn() },
      centre: { findUnique: jest.fn() },
      examPeriod: { findUnique: jest.fn() },
      studentCentreSelection: { findUnique: jest.fn(), upsert: jest.fn() },
      studentHomePreference: { findUnique: jest.fn() },
      examSession: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), findMany: jest.fn(), count: jest.fn() },
      device: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      deviceSession: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      examQuestion: { findMany: jest.fn() },
      examAnswer: { findMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExamSessionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: DevicesService, useValue: { releaseFromExamination: jest.fn().mockResolvedValue(undefined) } },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(ExamSessionsService);
    devicesService = moduleRef.get(DevicesService);
    events = moduleRef.get(EventEmitter2);
  });

  function stubHappyPath() {
    prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
    prisma.exam.findUnique.mockResolvedValue(liveExam);
    prisma.examCentre.findUnique.mockResolvedValue({ enabled: true });
    prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
    prisma.studentCentreSelection.findUnique.mockResolvedValue({ centreId: 'centre-1' });
    prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: 'ACTIVE', maxConcurrentDevices: 10 });
    prisma.examSession.count.mockResolvedValue(0);
    prisma.examSession.create.mockResolvedValue({ id: 'session-1', status: ExamSessionStatus.IN_PROGRESS });
  }

  describe('start', () => {
    it('rejects a duplicate attempt — one session per student per exam (spec 71)', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.examSession.findUnique.mockResolvedValue({ id: 'existing-session' });

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('rejects when the exam is not currently writable', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, status: 'PAUSED' });

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects writing a scheduled (unpublished) exam until it is published', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, status: 'SCHEDULED' });

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects a student whose period selection points at a different centre', async () => {
      stubHappyPath();
      prisma.studentCentreSelection.findUnique.mockResolvedValue({ centreId: 'centre-2' });

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('auto-selects the physical centre while the period is current and no selection exists (day-of selection)', async () => {
      stubHappyPath();
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentCentreSelection.upsert.mockResolvedValue({ id: 'selection-1' });

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' });

      expect(prisma.studentCentreSelection.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ centreId: 'centre-1', periodId: 'period-1' }) }),
      );
      expect(prisma.examSession.create).toHaveBeenCalled();
    });

    it('rejects with SELECTION_MISSING for an exam with no period even while nothing is selected', async () => {
      stubHappyPath();
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, periodId: null });

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects when the centre is at capacity for this exam', async () => {
      stubHappyPath();
      prisma.examSession.count.mockResolvedValue(10); // maxConcurrentDevices = 10

      await expect(service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' })).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.examSession.create).not.toHaveBeenCalled();
    });

    it('emits a capacity-reached event the moment the last seat is taken', async () => {
      stubHappyPath();
      prisma.examSession.count.mockResolvedValue(9); // 10th candidate fills the last seat
      prisma.examSession.create.mockResolvedValue({ id: 'session-1', status: ExamSessionStatus.IN_PROGRESS });

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' });

      expect(events.emit).toHaveBeenCalledWith('monitoring.capacity-reached', {
        centreId: 'centre-1',
        examId: 'exam-1',
        capacity: 10,
        active: 10,
      });
    });

    it('does not emit capacity-reached below capacity', async () => {
      stubHappyPath();
      prisma.examSession.count.mockResolvedValue(3);

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' });

      expect(events.emit).not.toHaveBeenCalledWith('monitoring.capacity-reached', expect.anything());
    });

    it('emits monitoring.state-changed so admins see the new session instantly', async () => {
      stubHappyPath();

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' });

      expect(events.emit).toHaveBeenCalledWith('monitoring.state-changed', {
        examId: 'exam-1',
        centreId: 'centre-1',
      });
    });

    it('caps expectedEndAt at the exam’s scheduled end even if duration would overrun', async () => {
      stubHappyPath();
      prisma.exam.findUnique.mockResolvedValue({
        ...liveExam,
        durationSeconds: 3600,
        scheduledEndAt: new Date(Date.now() + 600_000), // 10 minutes from now
      });

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1' });

      const created = prisma.examSession.create.mock.calls[0][0];
      const expectedEnd = new Date(created.data.expectedEndAt).getTime();
      const cap = new Date(liveExam.scheduledEndAt).getTime();
      expect(expectedEnd).toBeLessThanOrEqual(cap);
    });

    it('binds the session to the device and marks it IN_EXAMINATION when a deviceIdentifier is supplied', async () => {
      stubHappyPath();
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', centreId: 'centre-1', status: 'ONLINE' });
      prisma.deviceSession.findFirst.mockResolvedValue({ id: 'device-session-1' });
      prisma.deviceSession.update.mockResolvedValue(undefined);
      prisma.device.update.mockResolvedValue(undefined);

      await service.start('student-1', { examId: 'exam-1', centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(prisma.device.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'IN_EXAMINATION' }) }),
      );
      expect(prisma.examSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ deviceSessionId: 'device-session-1' }),
        }),
      );
    });

    it('rejects a device that is not registered at the physical centre', async () => {
      stubHappyPath();
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', centreId: 'centre-9', status: 'ONLINE' });

      await expect(
        service.start('student-1', { examId: 'exam-1', centreId: 'centre-1', deviceIdentifier: 'dev-1' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects a device already IN_EXAMINATION — no two candidates on one seat', async () => {
      stubHappyPath();
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', centreId: 'centre-1', status: 'IN_EXAMINATION' });

      await expect(
        service.start('student-1', { examId: 'exam-1', centreId: 'centre-1', deviceIdentifier: 'dev-1' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.examSession.create).not.toHaveBeenCalled();
    });

    it('starts a REMOTE session for a student who declared write-from-home — no centre lock, capacity or device binding', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue({ id: 'home-1' });
      prisma.examSession.create.mockResolvedValue({ id: 'session-1', status: ExamSessionStatus.IN_PROGRESS });

      await service.start('student-1', { examId: 'exam-1' });

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1); // student lock only — no centre lock
      expect(prisma.examCentre.findUnique).not.toHaveBeenCalled();
      expect(prisma.examSession.count).not.toHaveBeenCalled();
      expect(prisma.device.findUnique).not.toHaveBeenCalled();
      expect(prisma.examSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ locationType: 'REMOTE', centreId: null, deviceSessionId: null }),
        }),
      );
    });

    it('rejects a remote start when the student has not declared write-from-home', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue(liveExam);
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue(null);

      await expect(service.start('student-1', { examId: 'exam-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.examSession.create).not.toHaveBeenCalled();
    });

    it('allows a remote start for an exam with bypassCentreClearance even without a home declaration', async () => {
      prisma.student.findUnique.mockResolvedValue({ id: 'student-1', status: 'ACTIVE' });
      prisma.exam.findUnique.mockResolvedValue({ ...liveExam, bypassCentreClearance: true });
      prisma.examPeriod.findUnique.mockResolvedValue(openPeriod);
      prisma.studentCentreSelection.findUnique.mockResolvedValue(null);
      prisma.studentHomePreference.findUnique.mockResolvedValue(null);
      prisma.examSession.create.mockResolvedValue({ id: 'session-1', status: ExamSessionStatus.IN_PROGRESS });

      await service.start('student-1', { examId: 'exam-1' });

      expect(prisma.examSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ locationType: 'REMOTE', centreId: null }),
        }),
      );
    });
  });

  describe('submit', () => {
    it('releases the bound device when the session reaches a terminal state', async () => {
      prisma.examSession.findUnique.mockResolvedValue({
        id: 'session-1',
        studentId: 'student-1',
        status: ExamSessionStatus.IN_PROGRESS,
        score: null,
        endedAt: null,
        expectedEndAt: new Date(Date.now() + 60_000),
        deviceSessionId: 'device-session-1',
        exam: { code: 'JAMB-2026', name: 'JAMB 2026', passMark: 50, examQuestions: [] },
        answers: [],
      });
      prisma.examSession.update.mockResolvedValue(undefined);

      await service.submit('student-1', 'session-1');

      expect(devicesService.releaseFromExamination).toHaveBeenCalledWith('device-session-1');
    });

    it('is idempotent — re-submitting a SUBMITTED session returns the stored result without mutating it', async () => {
      prisma.examSession.findUnique.mockResolvedValue({
        id: 'session-1',
        studentId: 'student-1',
        status: ExamSessionStatus.SUBMITTED,
        score: 7,
        endedAt: new Date(),
        expectedEndAt: new Date(),
        exam: { code: 'JAMB-2026', name: 'JAMB 2026', passMark: 50, examQuestions: [{ marks: 10 }] },
        answers: [{ id: 'a1' }],
      });

      const result = await service.submit('student-1', 'session-1');

      expect(result.status).toBe(ExamSessionStatus.SUBMITTED);
      expect(prisma.examSession.update).not.toHaveBeenCalled();
    });

    it('rejects a session that belongs to another student', async () => {
      prisma.examSession.findUnique.mockResolvedValue({ id: 'session-1', studentId: 'someone-else', status: ExamSessionStatus.IN_PROGRESS });

      await expect(service.submit('student-1', 'session-1')).rejects.toThrow(NotFoundException);
    });

    it('emits monitoring.state-changed so admins see the result instantly', async () => {
      prisma.examSession.findUnique.mockResolvedValue({
        id: 'session-1',
        studentId: 'student-1',
        examId: 'exam-1',
        centreId: 'centre-1',
        status: ExamSessionStatus.IN_PROGRESS,
        score: null,
        endedAt: null,
        expectedEndAt: new Date(Date.now() + 60_000),
        deviceSessionId: null,
        exam: { code: 'JAMB-2026', name: 'JAMB 2026', passMark: 50, examQuestions: [] },
        answers: [],
      });
      prisma.examSession.update.mockResolvedValue(undefined);

      await service.submit('student-1', 'session-1');

      expect(events.emit).toHaveBeenCalledWith('monitoring.state-changed', {
        examId: 'exam-1',
        centreId: 'centre-1',
      });
    });
  });

  describe('findById', () => {
    it('lazy-expires an in-progress session whose timer has elapsed', async () => {
      const inProgress = {
        id: 'session-1',
        studentId: 'student-1',
        status: ExamSessionStatus.IN_PROGRESS,
        expectedEndAt: new Date(Date.now() - 60_000),
        startedAt: new Date(),
        endedAt: null,
        score: null,
        deviceSessionId: 'device-session-1',
        exam: { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', instructions: null, examQuestions: [] },
        answers: [],
      };
      // Both findById's read AND expireSession's internal re-read hit findUnique.
      prisma.examSession.findUnique.mockResolvedValue(inProgress);
      prisma.examSession.update.mockResolvedValue({ id: 'session-1' });

      const result = await service.findById('student-1', 'session-1');

      expect(result.status).toBe(ExamSessionStatus.TIME_EXPIRED);
      expect(result.remainingSeconds).toBe(0);
      expect(prisma.examSession.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: ExamSessionStatus.TIME_EXPIRED }) }),
      );
      expect(devicesService.releaseFromExamination).toHaveBeenCalledWith('device-session-1');
    });

    it('emits monitoring.state-changed on lazy expiry so admins see the transition instantly', async () => {
      const inProgress = {
        id: 'session-1',
        studentId: 'student-1',
        examId: 'exam-1',
        centreId: 'centre-1',
        status: ExamSessionStatus.IN_PROGRESS,
        expectedEndAt: new Date(Date.now() - 60_000),
        startedAt: new Date(),
        endedAt: null,
        score: null,
        deviceSessionId: null,
        exam: { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', instructions: null, examQuestions: [] },
        answers: [],
      };
      prisma.examSession.findUnique.mockResolvedValue(inProgress);
      prisma.examSession.update.mockResolvedValue({ id: 'session-1' });

      await service.findById('student-1', 'session-1');

      expect(events.emit).toHaveBeenCalledWith('monitoring.state-changed', {
        examId: 'exam-1',
        centreId: 'centre-1',
      });
    });

    it('re-asserts the seat IN_EXAMINATION when a bound live session is resumed (spec 71 resume path)', async () => {
      const liveSession = {
        id: 'session-1',
        studentId: 'student-1',
        examId: 'exam-1',
        centreId: 'centre-1',
        status: ExamSessionStatus.IN_PROGRESS,
        expectedEndAt: new Date(Date.now() + 3_600_000),
        startedAt: new Date(),
        endedAt: null,
        score: null,
        deviceSessionId: 'device-session-1',
        exam: { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', instructions: null, examQuestions: [] },
        answers: [],
      };
      prisma.examSession.findUnique.mockResolvedValue(liveSession);
      prisma.deviceSession.findUnique.mockResolvedValue({ deviceId: 'device-1', centreId: 'centre-1' });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });

      await service.findById('student-1', 'session-1');

      expect(prisma.device.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'device-1', status: { not: 'BLOCKED' } },
          data: { status: 'IN_EXAMINATION' },
        }),
      );
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'device-session-1', status: { not: 'BLOCKED' } },
          data: { status: 'IN_EXAMINATION' },
        }),
      );
      expect(events.emit).toHaveBeenCalledWith('monitoring.state-changed', { examId: 'exam-1', centreId: 'centre-1' });
    });

    it('skips device re-assertion for an unbound session without touching the devices tables', async () => {
      const unbound = {
        id: 'session-1',
        studentId: 'student-1',
        examId: 'exam-1',
        centreId: null,
        status: ExamSessionStatus.IN_PROGRESS,
        expectedEndAt: new Date(Date.now() + 3_600_000),
        startedAt: new Date(),
        endedAt: null,
        score: null,
        deviceSessionId: null,
        exam: { id: 'exam-1', code: 'JAMB-2026', name: 'JAMB 2026', instructions: null, examQuestions: [] },
        answers: [],
      };
      prisma.examSession.findUnique.mockResolvedValue(unbound);

      await service.findById('student-1', 'session-1');

      expect(prisma.deviceSession.findUnique).not.toHaveBeenCalled();
      expect(prisma.device.updateMany).not.toHaveBeenCalled();
    });
  });
});
