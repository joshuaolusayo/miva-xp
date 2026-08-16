import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ExamStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ExamQuestionsService } from './exam-questions.service';

function csv(rows: string[]): Buffer {
  const header = 'question_number,question_type,question_text,option_a,option_b,option_c,option_d,correct_answer,marks';
  return Buffer.from([header, ...rows].join('\n'));
}

describe('ExamQuestionsService', () => {
  let service: ExamQuestionsService;
  let prisma: {
    exam: { findUnique: jest.Mock; update: jest.Mock };
    examQuestion: { findMany: jest.Mock; count: jest.Mock; createMany: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      exam: { findUnique: jest.fn(), update: jest.fn() },
      examQuestion: { findMany: jest.fn(), count: jest.fn(), createMany: jest.fn() },
      $queryRaw: jest.fn(),
      // importFromCsv row-locks the exam via an interactive transaction;
      // `list`/other callers still use the plain array form — support both,
      // same pattern as devices.service.spec.ts.
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [ExamQuestionsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(ExamQuestionsService);
  });

  describe('importFromCsv', () => {
    it('throws NotFoundException for an unknown exam', async () => {
      prisma.exam.findUnique.mockResolvedValue(null);
      await expect(
        service.importFromCsv('exam-1', { buffer: csv([]), size: 10 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects uploads once the exam has left Draft/Scheduled', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.LIVE, version: 1 });
      const buffer = csv(['1,SHORT_ANSWER,"Q?",,,,,answer,1']);

      await expect(service.importFromCsv('exam-1', { buffer, size: buffer.length })).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.examQuestion.createMany).not.toHaveBeenCalled();
    });

    it('rejects the whole file when any row is invalid (all-or-nothing)', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT, version: 1 });
      const buffer = csv([
        '1,SINGLE_CHOICE,"Valid question?",A opt,B opt,,,A,1',
        '2,SINGLE_CHOICE,"Bad row - no options",,,,,,1',
      ]);

      await expect(service.importFromCsv('exam-1', { buffer, size: buffer.length })).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.examQuestion.createMany).not.toHaveBeenCalled();
    });

    it('rejects duplicate question_number values within the same file', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT, version: 1 });
      const buffer = csv([
        '1,SHORT_ANSWER,"Q1?",,,,,answer-1,1',
        '1,SHORT_ANSWER,"Q2?",,,,,answer-2,1',
      ]);

      await expect(service.importFromCsv('exam-1', { buffer, size: buffer.length })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('imports at version 1 (no bump) when this is the exam\'s first question set', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT, version: 1 });
      prisma.examQuestion.count.mockResolvedValue(0);
      prisma.examQuestion.createMany.mockResolvedValue({ count: 1 });
      const buffer = csv(['1,TRUE_FALSE,"Q?",,,,,TRUE,1']);

      const result = await service.importFromCsv('exam-1', { buffer, size: buffer.length });

      expect(result).toEqual({ version: 1, imported: 1 });
      expect(prisma.exam.update).not.toHaveBeenCalled();
    });

    it('bumps the exam version on a re-import and keeps the old rows', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT, version: 1 });
      prisma.examQuestion.count.mockResolvedValue(5);
      prisma.examQuestion.createMany.mockResolvedValue({ count: 1 });
      prisma.exam.update.mockResolvedValue({ id: 'exam-1', version: 2 });
      const buffer = csv(['1,TRUE_FALSE,"Q?",,,,,FALSE,1']);

      const result = await service.importFromCsv('exam-1', { buffer, size: buffer.length });

      expect(result).toEqual({ version: 2, imported: 1 });
      expect(prisma.exam.update).toHaveBeenCalledWith({ where: { id: 'exam-1' }, data: { version: 2 } });
      // Row-locks the exam for the version-bump decision (spec section 71 pattern) — guards against two concurrent uploads racing to the same version.
      expect(prisma.$queryRaw).toHaveBeenCalled();
    });

    it('accepts a valid multiple-choice row with a multi-letter answer', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', status: ExamStatus.DRAFT, version: 1 });
      prisma.examQuestion.count.mockResolvedValue(0);
      prisma.examQuestion.createMany.mockResolvedValue({ count: 1 });
      const buffer = csv(['1,MULTIPLE_CHOICE,"Pick two",A opt,B opt,C opt,,"A,C",2']);

      const result = await service.importFromCsv('exam-1', { buffer, size: buffer.length });

      expect(result.imported).toBe(1);
      expect(prisma.examQuestion.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [expect.objectContaining({ correctAnswer: 'A,C', questionNumber: 1 })],
        }),
      );
    });
  });

  describe('list', () => {
    it('only returns questions matching the exam\'s current version', async () => {
      prisma.exam.findUnique.mockResolvedValue({ id: 'exam-1', version: 2 });
      prisma.examQuestion.findMany.mockResolvedValue([]);

      await service.list('exam-1');

      expect(prisma.examQuestion.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { examId: 'exam-1', version: 2 } }),
      );
    });
  });
});
