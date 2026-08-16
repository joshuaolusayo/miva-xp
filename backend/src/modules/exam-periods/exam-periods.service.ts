import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateExamPeriodDto } from './dto/create-exam-period.dto';
import { UpdateExamPeriodDto } from './dto/update-exam-period.dto';

/**
 * Exam periods — dated examination windows. Centre selection is per PERIOD
 * (spec section 96): a student picks one writing centre per period and it
 * applies to every exam in that period until an admin changes it.
 *
 * A period is a first-class container: admins create/edit it (name + window),
 * attach examinations to it, remove examinations from it, or delete it
 * entirely (attached exams are detached, never deleted).
 */
@Injectable()
export class ExamPeriodsService {
  constructor(private readonly prisma: PrismaService) {}

  private static assertWindow(startsAt: Date, endsAt: Date) {
    if (endsAt <= startsAt) {
      throw new BadRequestException('The period end must be after its start.');
    }
  }

  private withCounts() {
    return {
      include: { _count: { select: { exams: true, selections: true } } },
    } as const;
  }

  private async getOrThrow(id: string) {
    const period = await this.prisma.examPeriod.findUnique({
      where: { id },
      ...this.withCounts(),
    });
    if (!period) {
      throw new NotFoundException('Exam period not found.');
    }
    return period;
  }

  /** A period with its member examinations (used by the management portal's membership UI). */
  async findOne(id: string) {
    const period = await this.prisma.examPeriod.findUnique({
      where: { id },
      include: {
        _count: { select: { exams: true, selections: true } },
        exams: {
          select: { id: true, code: true, name: true, status: true, scheduledStartAt: true },
          orderBy: { scheduledStartAt: 'asc' },
        },
      },
    });
    if (!period) {
      throw new NotFoundException('Exam period not found.');
    }
    return period;
  }

  async create(dto: CreateExamPeriodDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    ExamPeriodsService.assertWindow(startsAt, endsAt);

    return this.prisma.examPeriod.create({
      data: { name: dto.name.trim(), startsAt, endsAt },
      ...this.withCounts(),
    });
  }

  async list() {
    return this.prisma.examPeriod.findMany({
      orderBy: { startsAt: 'desc' },
      ...this.withCounts(),
    });
  }

  /** The period that is current right now (now ∈ [startsAt, endsAt)) — or 404. */
  async findCurrent(now: Date = new Date()) {
    const period = await this.prisma.examPeriod.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { startsAt: 'desc' },
      ...this.withCounts(),
    });
    if (!period) {
      throw new NotFoundException('No exam period is currently active.');
    }
    return period;
  }

  /** Edit the period's name and/or window. Dates are validated against each other. */
  async update(id: string, dto: UpdateExamPeriodDto) {
    const period = await this.getOrThrow(id);

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : period.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : period.endsAt;
    ExamPeriodsService.assertWindow(startsAt, endsAt);

    return this.prisma.examPeriod.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.startsAt ? { startsAt } : {}),
        ...(dto.endsAt ? { endsAt } : {}),
      },
      ...this.withCounts(),
    });
  }

  /** Attach examinations to this period (idempotent — an exam already here is a no-op). */
  async attachExams(id: string, examIds: string[]) {
    await this.getOrThrow(id);

    const found = await this.prisma.exam.count({ where: { id: { in: examIds } } });
    if (found !== examIds.length) {
      throw new BadRequestException('One or more examinations do not exist.');
    }

    await this.prisma.exam.updateMany({ where: { id: { in: examIds } }, data: { periodId: id } });
    return this.getOrThrow(id);
  }

  /** Detach a single examination from this period (the exam keeps everything but its period). */
  async removeExam(periodId: string, examId: string) {
    await this.getOrThrow(periodId);

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, periodId: true },
    });
    if (!exam) {
      throw new NotFoundException('Examination not found.');
    }
    if (exam.periodId !== periodId) {
      throw new BadRequestException('That examination is not attached to this exam period.');
    }

    await this.prisma.exam.update({ where: { id: examId }, data: { periodId: null } });
    return this.getOrThrow(periodId);
  }

  /**
   * Delete the period. This is intentionally destructive: attached exams are
   * DETACHED (onDelete: SetNull) but every student's centre selection for the
   * period is PURGED (onDelete: Cascade). The response reports both counts so
   * the UI can state exactly what was lost.
   */
  async remove(id: string) {
    const period = await this.getOrThrow(id);
    const detachedExams = period._count.exams;
    const purgedSelections = period._count.selections;
    await this.prisma.examPeriod.delete({ where: { id } });
    return { id, detachedExams, purgedSelections };
  }
}
