import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ExamAvailabilityMode, ExamStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateExamDto } from './dto/create-exam.dto';
import { UpdateExamDto } from './dto/update-exam.dto';
import { ListExamsDto } from './dto/list-exams.dto';

/**
 * Explicit lifecycle transition table (spec sections 12, 17, 72). Anything
 * not listed here is rejected — an exam's question set/duration/schedule
 * must never change "silently" once it has left DRAFT.
 */
const ALLOWED_TRANSITIONS: Record<ExamStatus, ExamStatus[]> = {
  [ExamStatus.DRAFT]: [ExamStatus.SCHEDULED, ExamStatus.LIVE],
  [ExamStatus.SCHEDULED]: [ExamStatus.LIVE, ExamStatus.DRAFT],
  [ExamStatus.LIVE]: [ExamStatus.PAUSED, ExamStatus.CLOSED],
  [ExamStatus.PAUSED]: [ExamStatus.LIVE, ExamStatus.CLOSED],
  [ExamStatus.CLOSED]: [ExamStatus.ARCHIVED, ExamStatus.LIVE],
  [ExamStatus.ARCHIVED]: [],
};

@Injectable()
export class ExamsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateExamDto) {
    const existing = await this.prisma.exam.findUnique({ where: { code: dto.code.trim() } });
    if (existing) throw new BadRequestException('An examination with this code already exists.');

    const start = new Date(dto.scheduledStartAt);
    const end = new Date(dto.scheduledEndAt);
    if (end <= start) throw new BadRequestException('Scheduled end time must be after the start time.');

    await this.assertPeriodExists(dto.periodId);

    return this.prisma.exam.create({
      data: {
        code: dto.code.trim(),
        name: dto.name.trim(),
        description: dto.description,
        instructions: dto.instructions,
        scheduledStartAt: start,
        scheduledEndAt: end,
        durationSeconds: dto.durationSeconds,
        maxScore: dto.maxScore,
        passMark: dto.passMark,
        availabilityMode: dto.availabilityMode ?? ExamAvailabilityMode.ALL_ACTIVE_CENTRES,
        bypassCentreClearance: dto.bypassCentreClearance ?? false,
        periodId: dto.periodId,
        status: ExamStatus.DRAFT,
      },
    });
  }

  async list(params: ListExamsDto) {
    const { page, pageSize, search, status } = params;
    const where: Prisma.ExamWhereInput = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.exam.count({ where }),
      this.prisma.exam.findMany({
        where,
        orderBy: { scheduledStartAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { examCentres: true, examSessions: true } } },
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async findById(id: string) {
    const exam = await this.prisma.exam.findUnique({
      where: { id },
      include: { examCentres: { include: { centre: true } }, period: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    // Counted separately (rather than a raw `_count.examQuestions`) because
    // old question-set versions are kept, not deleted, on re-import — a
    // plain relation count would silently include every superseded version.
    const questionCount = await this.prisma.examQuestion.count({ where: { examId: id, version: exam.version } });
    return { ...exam, questionCount };
  }

  /**
   * Field-level editability by status:
   * - DRAFT / SCHEDULED: every field (only `code` is immutable).
   * - LIVE / PAUSED: only the clearance bypass and the exam's PERIOD — both
   *   are metadata that decide whose centre selection gates sign-in; they
   *   never touch exam content, so editing them must not require pausing
   *   (and thus disrupting) the exam.
   * - CLOSED / ARCHIVED: nothing (re-open first via the `reopen` action).
   */
  async update(id: string, dto: UpdateExamDto) {
    const exam = await this.getRawOrThrow(id);

    if (exam.status === ExamStatus.CLOSED || exam.status === ExamStatus.ARCHIVED) {
      throw new BadRequestException('This examination can no longer be edited directly — it is closed or archived.');
    }

    if (exam.status === ExamStatus.LIVE || exam.status === ExamStatus.PAUSED) {
      const allowedFields = new Set<string>(['bypassCentreClearance', 'periodId']);
      const disallowed = Object.keys(dto).filter((k) => !allowedFields.has(k));
      if (disallowed.length > 0) {
        throw new BadRequestException(
          'While the examination is live or paused, only the clearance bypass and the exam period can be changed.',
        );
      }
    }

    if (dto.scheduledStartAt || dto.scheduledEndAt) {
      const start = new Date(dto.scheduledStartAt ?? exam.scheduledStartAt);
      const end = new Date(dto.scheduledEndAt ?? exam.scheduledEndAt);
      if (end <= start) throw new BadRequestException('Scheduled end time must be after the start time.');
    }

    await this.assertPeriodExists(dto.periodId);

    return this.prisma.exam.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.instructions !== undefined ? { instructions: dto.instructions } : {}),
        ...(dto.scheduledStartAt ? { scheduledStartAt: new Date(dto.scheduledStartAt) } : {}),
        ...(dto.scheduledEndAt ? { scheduledEndAt: new Date(dto.scheduledEndAt) } : {}),
        ...(dto.durationSeconds !== undefined ? { durationSeconds: dto.durationSeconds } : {}),
        ...(dto.maxScore !== undefined ? { maxScore: dto.maxScore } : {}),
        ...(dto.passMark !== undefined ? { passMark: dto.passMark } : {}),
        ...(dto.availabilityMode ? { availabilityMode: dto.availabilityMode } : {}),
        ...(dto.periodId !== undefined ? { periodId: dto.periodId } : {}),
        ...(dto.bypassCentreClearance !== undefined ? { bypassCentreClearance: dto.bypassCentreClearance } : {}),
      },
    });
  }

  /** DRAFT -> SCHEDULED: locks the exam in as "ready", without going live yet. */
  async schedule(id: string) {
    return this.transition(id, ExamStatus.SCHEDULED);
  }

  async publish(id: string) {
    return this.transition(id, ExamStatus.LIVE);
  }

  async pause(id: string) {
    return this.transition(id, ExamStatus.PAUSED);
  }

  async resume(id: string) {
    return this.transition(id, ExamStatus.LIVE);
  }

  async close(id: string) {
    return this.transition(id, ExamStatus.CLOSED);
  }

  async archive(id: string) {
    return this.transition(id, ExamStatus.ARCHIVED);
  }

  /** CLOSED -> LIVE: re-opens a closed exam so students/centres can write again (used for test replays/returns). */
  async reopen(id: string) {
    return this.transition(id, ExamStatus.LIVE);
  }

  private async transition(id: string, next: ExamStatus) {
    const exam = await this.getRawOrThrow(id);
    const allowed = ALLOWED_TRANSITIONS[exam.status] ?? [];
    if (!allowed.includes(next)) {
      throw new BadRequestException(`Cannot move examination from ${exam.status} to ${next}.`);
    }
    return this.prisma.exam.update({ where: { id }, data: { status: next } });
  }

  private async getRawOrThrow(id: string) {
    const exam = await this.prisma.exam.findUnique({ where: { id } });
    if (!exam) throw new NotFoundException('Examination not found.');
    return exam;
  }

  /** An exam may only reference a period that actually exists. */
  private async assertPeriodExists(periodId?: string): Promise<void> {
    if (!periodId) return;
    const period = await this.prisma.examPeriod.findUnique({ where: { id: periodId }, select: { id: true } });
    if (!period) throw new BadRequestException('The selected exam period does not exist.');
  }
}
