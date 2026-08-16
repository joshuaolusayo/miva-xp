import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '@/prisma/prisma.service';
import { ExamPeriodsService } from './exam-periods.service';

describe('ExamPeriodsService', () => {
  let service: ExamPeriodsService;
  let prisma: {
    examPeriod: {
      create: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    exam: { count: jest.Mock; updateMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      examPeriod: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
      exam: { count: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [ExamPeriodsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(ExamPeriodsService);
  });

  it('rejects a period whose end is not after its start', async () => {
    await expect(
      service.create({ name: 'Bad period', startsAt: '2026-09-01T00:00:00Z', endsAt: '2026-09-01T00:00:00Z' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create({ name: 'Bad period', startsAt: '2026-09-02T00:00:00Z', endsAt: '2026-09-01T00:00:00Z' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.examPeriod.create).not.toHaveBeenCalled();
  });

  it('creates a valid period', async () => {
    prisma.examPeriod.create.mockResolvedValue({ id: 'period-1' });

    await service.create({ name: '2026 Second Semester', startsAt: '2026-10-01T00:00:00Z', endsAt: '2026-12-31T00:00:00Z' });

    expect(prisma.examPeriod.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: '2026 Second Semester' }),
      }),
    );
  });

  it('finds the current period as now ∈ [startsAt, endsAt)', async () => {
    prisma.examPeriod.findFirst.mockResolvedValue({ id: 'period-1', name: 'Current' });

    const period = await service.findCurrent(new Date('2026-08-16T00:00:00Z'));

    expect(prisma.examPeriod.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { startsAt: { lte: new Date('2026-08-16T00:00:00Z') }, endsAt: { gt: new Date('2026-08-16T00:00:00Z') } },
      }),
    );
    expect(period.id).toBe('period-1');
  });

  it('404s when no period is currently active', async () => {
    prisma.examPeriod.findFirst.mockResolvedValue(null);

    await expect(service.findCurrent()).rejects.toThrow(NotFoundException);
  });

  it('returns a period with its member exams', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1', exams: [{ id: 'exam-a', code: 'MTH101' }] });

    const period = await service.findOne('period-1');

    expect(period.exams).toEqual([{ id: 'exam-a', code: 'MTH101' }]);
  });

  it('404s when fetching a single period that does not exist', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue(null);

    await expect(service.findOne('nope')).rejects.toThrow(NotFoundException);
  });

  it('404s when updating a period that does not exist', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue(null);

    await expect(service.update('nope', { name: 'X' })).rejects.toThrow(NotFoundException);
  });

  it('rejects an update whose window would be inverted', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1', startsAt: new Date('2026-08-01T00:00:00Z'), endsAt: new Date('2026-09-01T00:00:00Z') });

    await expect(service.update('period-1', { endsAt: '2026-07-01T00:00:00Z' })).rejects.toThrow(BadRequestException);
    expect(prisma.examPeriod.update).not.toHaveBeenCalled();
  });

  it('updates a period and trims the name', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1', startsAt: new Date('2026-08-01T00:00:00Z'), endsAt: new Date('2026-09-01T00:00:00Z') });
    prisma.examPeriod.update.mockResolvedValue({ id: 'period-1' });

    await service.update('period-1', { name: '  2026 First Semester  ', startsAt: '2026-08-01T00:00:00Z' });

    expect(prisma.examPeriod.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: '2026 First Semester' }),
      }),
    );
  });

  it('attaches exams to an existing period (idempotent set)', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1' });
    prisma.exam.count.mockResolvedValue(2);
    prisma.exam.updateMany.mockResolvedValue({ count: 2 });

    await service.attachExams('period-1', ['exam-a', 'exam-b']);

    expect(prisma.exam.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['exam-a', 'exam-b'] } },
      data: { periodId: 'period-1' },
    });
  });

  it('rejects attaching an exam ID that does not exist', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1' });
    prisma.exam.count.mockResolvedValue(1);

    await expect(service.attachExams('period-1', ['exam-a', 'missing'])).rejects.toThrow(BadRequestException);
    expect(prisma.exam.updateMany).not.toHaveBeenCalled();
  });

  it('detaches an exam from its period', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1' });
    prisma.exam.findUnique.mockResolvedValue({ id: 'exam-a', periodId: 'period-1' });

    await service.removeExam('period-1', 'exam-a');

    expect(prisma.exam.update).toHaveBeenCalledWith({ where: { id: 'exam-a' }, data: { periodId: null } });
  });

  it('refuses to detach an exam that belongs to another period', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1' });
    prisma.exam.findUnique.mockResolvedValue({ id: 'exam-a', periodId: 'period-2' });

    await expect(service.removeExam('period-1', 'exam-a')).rejects.toThrow(BadRequestException);
    expect(prisma.exam.update).not.toHaveBeenCalled();
  });

  it('deletes a period and reports detached exams + purged selections', async () => {
    prisma.examPeriod.findUnique.mockResolvedValue({ id: 'period-1', _count: { exams: 3, selections: 4 } });
    prisma.examPeriod.delete.mockResolvedValue({ id: 'period-1' });

    await expect(service.remove('period-1')).resolves.toEqual({ id: 'period-1', detachedExams: 3, purgedSelections: 4 });
    expect(prisma.examPeriod.delete).toHaveBeenCalledWith({ where: { id: 'period-1' } });
  });
});
