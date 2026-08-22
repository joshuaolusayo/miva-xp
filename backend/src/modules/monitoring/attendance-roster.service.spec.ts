import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AttendanceRosterService } from './attendance-roster.service';

describe('AttendanceRosterService', () => {
  let service: AttendanceRosterService;
  let prisma: {
    exam: { findUnique: jest.Mock };
    examSession: { findMany: jest.Mock };
    studentCentreSelection: { findMany: jest.Mock };
    centre: { findMany: jest.Mock };
  };

  const exam = {
    id: 'exam-1',
    code: 'CIT-101',
    name: 'Intro to Computing',
    status: 'LIVE',
    scheduledStartAt: new Date('2026-08-20T09:00:00Z'),
    scheduledEndAt: new Date('2026-08-20T11:00:00Z'),
    periodId: 'period-1',
  };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn() },
      examSession: { findMany: jest.fn() },
      studentCentreSelection: { findMany: jest.fn() },
      centre: { findMany: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [AttendanceRosterService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(AttendanceRosterService);
  });

  it('throws when the exam does not exist', async () => {
    prisma.exam.findUnique.mockResolvedValue(null);

    await expect(service.getExamStudentRoster('exam-1')).rejects.toThrow(NotFoundException);
  });

  it('lists every session row with its live status and derives ABSENT rows from period selections without a session', async () => {
    prisma.exam.findUnique.mockResolvedValue(exam);
    prisma.examSession.findMany.mockResolvedValue([
      {
        status: ExamSessionStatus.IN_PROGRESS,
        startedAt: new Date('2026-08-20T09:05:00Z'),
        expectedEndAt: new Date('2026-08-20T09:45:00Z'),
        endedAt: null,
        score: null,
        student: { id: 'stu-1', studentIdentifier: 'MIVA/001', name: 'Ada Obi' },
        centre: { id: 'centre-1' },
        deviceSession: { device: { deviceIdentifier: 'dev-a' } },
      },
      {
        status: ExamSessionStatus.SUBMITTED,
        startedAt: new Date('2026-08-20T09:02:00Z'),
        expectedEndAt: new Date('2026-08-20T09:42:00Z'),
        endedAt: new Date('2026-08-20T09:40:00Z'),
        score: 18,
        student: { id: 'stu-2', studentIdentifier: 'MIVA/002', name: 'Bola Ade' },
        centre: { id: 'centre-1' },
        deviceSession: null,
      },
    ]);
    prisma.studentCentreSelection.findMany.mockResolvedValue([
      { centreId: 'centre-1', student: { id: 'stu-1', studentIdentifier: 'MIVA/001', name: 'Ada Obi' } },
      { centreId: 'centre-1', student: { id: 'stu-2', studentIdentifier: 'MIVA/002', name: 'Bola Ade' } },
      { centreId: 'centre-2', student: { id: 'stu-3', studentIdentifier: 'MIVA/003', name: 'Chika Eze' } },
    ]);
    prisma.centre.findMany.mockResolvedValue([
      { id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub' },
      { id: 'centre-2', centreId: 'CBT-ABJ-00001', name: 'Abuja Hub' },
    ]);

    const result = await service.getExamStudentRoster('exam-1');

    expect(result.counts).toEqual({ total: 3, writingNow: 1, submitted: 1, timeExpired: 0, otherTerminal: 0, absent: 1 });
    expect(result.items).toHaveLength(3);
    // Writing first, then submitted, absent last.
    expect(result.items.map((r) => r.status)).toEqual(['IN_PROGRESS', 'SUBMITTED', 'ABSENT']);
    const absentRow = result.items[2];
    expect(absentRow.student.id).toBe('stu-3');
    expect(absentRow.centre!.centreId).toBe('CBT-ABJ-00001');
    expect(absentRow.startedAt).toBeNull();
    // Selection rows for students who DID start must not duplicate as absent.
    expect(result.items.filter((r) => r.status === 'ABSENT')).toHaveLength(1);
  });

  it('applies the centre filter to both sessions and absent selections and counts before any status filter', async () => {
    prisma.exam.findUnique.mockResolvedValue(exam);
    prisma.examSession.findMany.mockResolvedValue([]);
    prisma.studentCentreSelection.findMany.mockResolvedValue([
      { centreId: 'centre-1', student: { id: 'stu-3', studentIdentifier: 'MIVA/003', name: 'Chika Eze' } },
    ]);
    prisma.centre.findMany.mockResolvedValue([{ id: 'centre-1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub' }]);

    const result = await service.getExamStudentRoster('exam-1', { centreId: 'centre-1', status: 'ABSENT' });

    expect(prisma.examSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { examId: 'exam-1', centreId: 'centre-1' } }),
    );
    expect(prisma.studentCentreSelection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { periodId: 'period-1', centreId: 'centre-1' } }),
    );
    expect(result.counts.total).toBe(1);
    expect(result.counts.absent).toBe(1);
    expect(result.items.map((r) => r.status)).toEqual(['ABSENT']);
  });
});
