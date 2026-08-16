import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { ExamStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { csvTemplate, validateRows, type RowError } from './utils/question-csv.util';

/** A few thousand rows is far more than any single CBT exam needs — keeps parsing cheap and synchronous. */
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

// Re-exported so existing `import { RowError } from './exam-questions.service'`-style
// imports elsewhere keep working after the parsing/validation logic moved to
// utils/question-csv.util.ts.
export type { RowError };

export interface QuestionImportResult {
  version: number;
  imported: number;
}

/**
 * CSV question import for an examination (spec section 18/93). Deliberately
 * synchronous/in-request rather than a background job — a few thousand rows
 * parses in milliseconds, so the added complexity of a job queue + polling
 * UI isn't worth it at this scale. Revisit only if imports start regularly
 * exceeding MAX_FILE_SIZE_BYTES.
 */
@Injectable()
export class ExamQuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns only the exam's CURRENT version's questions — older versions are kept for session integrity, not shown here. */
  async list(examId: string) {
    const exam = await this.getExamOrThrow(examId);
    return this.prisma.examQuestion.findMany({
      where: { examId, version: exam.version },
      orderBy: { questionNumber: 'asc' },
    });
  }

  csvTemplate(): string {
    return csvTemplate();
  }

  /**
   * Replaces the exam's live question set from an uploaded CSV. All rows
   * are validated up front — a single bad row rejects the entire file, so
   * nothing is ever partially imported. Blocked once the exam has left
   * Draft/Scheduled — the question set is immutable from LIVE onward (spec
   * section 72); old versions stay in the table (referenced by any
   * already-created ExamAnswer rows) rather than being overwritten.
   */
  async importFromCsv(examId: string, file: { buffer: Buffer; size: number }): Promise<QuestionImportResult> {
    const exam = await this.getExamOrThrow(examId);
    if (exam.status !== ExamStatus.DRAFT && exam.status !== ExamStatus.SCHEDULED) {
      throw new BadRequestException('Questions can only be uploaded while an examination is Draft or Scheduled.');
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('CSV file is too large (max 2MB).');
    }

    let rawRows: Record<string, string>[];
    try {
      rawRows = parse(file.buffer, {
        columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
        bom: true,
      });
    } catch {
      throw new BadRequestException('Could not parse this file as CSV — check the format against the template.');
    }

    if (rawRows.length === 0) {
      throw new BadRequestException('The CSV file has no data rows.');
    }

    const { questions, rowErrors } = validateRows(rawRows);
    if (rowErrors.length > 0) {
      throw new BadRequestException({
        message: 'The uploaded file has validation errors — nothing was imported.',
        rowErrors,
      });
    }

    // Row-locks the exam for the duration of the version-bump decision +
    // write (same pattern as device-connect capacity, spec section 71) —
    // without this, two concurrent uploads to the same exam could both read
    // the same "existing count" / base version and both write at the same
    // target version, interleaving into one corrupted question set instead
    // of two cleanly-ordered versions.
    const result = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.$queryRaw`SELECT id FROM exams WHERE id = ${examId} FOR UPDATE`;

      const currentExam = await tx.exam.findUnique({ where: { id: examId } });
      if (!currentExam) throw new NotFoundException('Examination not found.');

      const existingCount = await tx.examQuestion.count({ where: { examId } });
      const version = existingCount > 0 ? currentExam.version + 1 : currentExam.version;

      if (existingCount > 0) {
        await tx.exam.update({ where: { id: examId }, data: { version } });
      }
      await tx.examQuestion.createMany({
        data: questions.map((q) => ({
          examId,
          version,
          questionNumber: q.questionNumber,
          questionType: q.questionType,
          questionText: q.questionText,
          options: (q.options ?? undefined) as Prisma.InputJsonValue | undefined,
          correctAnswer: q.correctAnswer,
          marks: q.marks,
        })),
      });

      return { version, imported: questions.length };
    });

    return result;
  }

  private async getExamOrThrow(examId: string) {
    const exam = await this.prisma.exam.findUnique({ where: { id: examId } });
    if (!exam) throw new NotFoundException('Examination not found.');
    return exam;
  }
}
