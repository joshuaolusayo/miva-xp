import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CentreStatus, Exam, ExamAvailabilityMode, ExamStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { UpdateExamCentreDto } from './dto/update-exam-centre.dto';

/**
 * Explicit examination-centre assignment (spec sections 14-15). Only
 * meaningful when Exam.availabilityMode === SELECTED_CENTRES — under
 * ALL_ACTIVE_CENTRES every active centre is implicitly authorised and this
 * table stays empty for that exam.
 */
@Injectable()
export class ExamCentresService {
  constructor(private readonly prisma: PrismaService) {}

  async list(examId: string) {
    await this.getExamOrThrow(examId);
    return this.prisma.examCentre.findMany({
      where: { examId },
      include: {
        centre: {
          select: { id: true, centreId: true, name: true, state: true, status: true, maxConcurrentDevices: true },
        },
      },
      orderBy: { centre: { name: 'asc' } },
    });
  }

  /**
   * The admin UI is a multi-select picker, so "save" means "this is now the
   * complete list" — but that only determines MEMBERSHIP. Centres that stay
   * selected across a re-assign keep their existing `enabled`/`capacity`
   * override untouched; only the actual diff (newly added / newly dropped
   * centres) is written. A blind delete-everything-then-recreate would
   * silently reset every retained centre's override on every save.
   */
  async assign(examId: string, centreIds: string[]) {
    const exam = await this.getExamOrThrow(examId);
    this.assertEditable(exam);

    if (exam.availabilityMode !== ExamAvailabilityMode.SELECTED_CENTRES) {
      throw new BadRequestException(
        'Switch this examination to "Selected centres" availability before assigning specific centres.',
      );
    }

    const uniqueIds = [...new Set(centreIds)];
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Select at least one centre.');
    }

    const centres = await this.prisma.centre.findMany({
      where: { id: { in: uniqueIds }, status: CentreStatus.ACTIVE },
      select: { id: true },
    });
    if (centres.length !== uniqueIds.length) {
      throw new BadRequestException('One or more selected centres do not exist or are not active.');
    }

    const existing: { centreId: string }[] = await this.prisma.examCentre.findMany({
      where: { examId },
      select: { centreId: true },
    });
    const existingIds = new Set<string>(existing.map((e) => e.centreId));
    const nextIds = new Set<string>(uniqueIds);
    const toRemove: string[] = [...existingIds].filter((id) => !nextIds.has(id));
    const toAdd: string[] = uniqueIds.filter((id) => !existingIds.has(id));

    await this.prisma.$transaction([
      ...(toRemove.length > 0 ? [this.prisma.examCentre.deleteMany({ where: { examId, centreId: { in: toRemove } } })] : []),
      ...(toAdd.length > 0 ? [this.prisma.examCentre.createMany({ data: toAdd.map((centreId) => ({ examId, centreId })) })] : []),
    ]);

    return this.list(examId);
  }

  async update(examId: string, centreId: string, dto: UpdateExamCentreDto) {
    const exam = await this.getExamOrThrow(examId);
    this.assertEditable(exam);

    const examCentre = await this.prisma.examCentre.findUnique({
      where: { examId_centreId: { examId, centreId } },
      include: { centre: { select: { maxConcurrentDevices: true } } },
    });
    if (!examCentre) throw new NotFoundException('This centre is not assigned to the examination.');

    if (dto.capacity != null && dto.capacity > examCentre.centre.maxConcurrentDevices) {
      throw new BadRequestException(
        `Capacity override cannot exceed this centre's device limit (${examCentre.centre.maxConcurrentDevices}).`,
      );
    }

    return this.prisma.examCentre.update({
      where: { id: examCentre.id },
      data: {
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
      },
    });
  }

  private assertEditable(exam: Exam) {
    if (exam.status !== ExamStatus.DRAFT && exam.status !== ExamStatus.SCHEDULED) {
      throw new BadRequestException('Centre assignment can only be changed before an examination goes live.');
    }
  }

  private async getExamOrThrow(examId: string) {
    const exam = await this.prisma.exam.findUnique({ where: { id: examId } });
    if (!exam) throw new NotFoundException('Examination not found.');
    return exam;
  }
}
