import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ExamAvailabilityMode, ExamStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ExamCentresService } from './exam-centres.service';

describe('ExamCentresService', () => {
  let service: ExamCentresService;
  let prisma: {
    exam: { findUnique: jest.Mock };
    centre: { findMany: jest.Mock };
    examCentre: { findMany: jest.Mock; deleteMany: jest.Mock; createMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn() },
      centre: { findMany: jest.fn() },
      examCentre: {
        findMany: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [ExamCentresService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(ExamCentresService);
  });

  describe('assign', () => {
    it('throws NotFoundException for an unknown exam', async () => {
      prisma.exam.findUnique.mockResolvedValue(null);
      await expect(service.assign('exam-1', ['centre-1'])).rejects.toThrow(NotFoundException);
    });

    it('rejects assignment once the exam is live or later', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.LIVE,
        availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      });
      await expect(service.assign('exam-1', ['centre-1'])).rejects.toThrow(BadRequestException);
      expect(prisma.examCentre.createMany).not.toHaveBeenCalled();
    });

    it('rejects assignment when the exam is not in SELECTED_CENTRES mode', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.DRAFT,
        availabilityMode: ExamAvailabilityMode.ALL_ACTIVE_CENTRES,
      });
      await expect(service.assign('exam-1', ['centre-1'])).rejects.toThrow(BadRequestException);
    });

    it('rejects an empty centre list', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.DRAFT,
        availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      });
      await expect(service.assign('exam-1', [])).rejects.toThrow(BadRequestException);
    });

    it('rejects when a selected centre does not exist or is not active', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.DRAFT,
        availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      });
      prisma.centre.findMany.mockResolvedValue([{ id: 'centre-1' }]); // only one of two found/active

      await expect(service.assign('exam-1', ['centre-1', 'centre-2'])).rejects.toThrow(BadRequestException);
      expect(prisma.examCentre.createMany).not.toHaveBeenCalled();
    });

    it('writes only the diff (adds/removes) on first assignment, de-duping the input', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.DRAFT,
        availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      });
      prisma.centre.findMany.mockResolvedValue([{ id: 'centre-1' }, { id: 'centre-2' }]);
      prisma.examCentre.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]); // no existing rows yet
      prisma.examCentre.createMany.mockResolvedValue({ count: 2 });

      await service.assign('exam-1', ['centre-1', 'centre-2', 'centre-1']); // duplicate id de-duped

      expect(prisma.examCentre.deleteMany).not.toHaveBeenCalled();
      expect(prisma.examCentre.createMany).toHaveBeenCalledWith({
        data: [
          { examId: 'exam-1', centreId: 'centre-1' },
          { examId: 'exam-1', centreId: 'centre-2' },
        ],
      });
    });

    it('preserves the enabled/capacity override of a centre that stays selected across a re-assign', async () => {
      prisma.exam.findUnique.mockResolvedValue({
        id: 'exam-1',
        status: ExamStatus.DRAFT,
        availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      });
      prisma.centre.findMany.mockResolvedValue([{ id: 'centre-1' }, { id: 'centre-2' }]);
      // centre-1 was already assigned (with an override) and stays selected; centre-3 is dropped; centre-2 is new.
      prisma.examCentre.findMany.mockResolvedValueOnce([{ centreId: 'centre-1' }, { centreId: 'centre-3' }]).mockResolvedValueOnce([]);
      prisma.examCentre.deleteMany.mockResolvedValue({ count: 1 });
      prisma.examCentre.createMany.mockResolvedValue({ count: 1 });

      await service.assign('exam-1', ['centre-1', 'centre-2']);

      // centre-1 is untouched (no delete, no re-create) — its existing override row survives.
      expect(prisma.examCentre.deleteMany).toHaveBeenCalledWith({ where: { examId: 'exam-1', centreId: { in: ['centre-3'] } } });
      expect(prisma.examCentre.createMany).toHaveBeenCalledWith({ data: [{ examId: 'exam-1', centreId: 'centre-2' }] });
    });
  });

  describe('update', () => {
    it('throws NotFoundException when the centre is not assigned to the exam', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT });
      prisma.examCentre.findUnique.mockResolvedValue(null);

      await expect(service.update('exam-1', 'centre-1', { enabled: false })).rejects.toThrow(NotFoundException);
    });

    it('rejects a capacity override above the centre\'s own device limit', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT });
      prisma.examCentre.findUnique.mockResolvedValue({
        id: 'ec-1',
        centre: { maxConcurrentDevices: 20 },
      });

      await expect(service.update('exam-1', 'centre-1', { capacity: 50 })).rejects.toThrow(BadRequestException);
      expect(prisma.examCentre.update).not.toHaveBeenCalled();
    });

    it('updates enabled/capacity when valid', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT });
      prisma.examCentre.findUnique.mockResolvedValue({
        id: 'ec-1',
        centre: { maxConcurrentDevices: 20 },
      });
      prisma.examCentre.update.mockResolvedValue({ id: 'ec-1', enabled: true, capacity: 10 });

      const result = await service.update('exam-1', 'centre-1', { capacity: 10 });

      expect(result.capacity).toBe(10);
      expect(prisma.examCentre.update).toHaveBeenCalledWith({
        where: { id: 'ec-1' },
        data: { capacity: 10 },
      });
    });
  });
});
