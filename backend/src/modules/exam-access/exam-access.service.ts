import { Injectable, NotFoundException } from '@nestjs/common';
import { ExamStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CLEARANCE_MESSAGES, evaluateClearance, isSelectionWindowOpen } from '@/modules/students/utils/centre-selection.util';
import { ValidateCentreAccessDto } from './dto/validate-centre-access.dto';

/**
 * The exam-access layer (spec sections 21, 28, 29, 74, 96) — the backend's
 * decision point for "can this student write this exam here". Nothing here
 * is advisory: the actual ExamSession start re-runs the same checks inside
 * a transaction (ExamSessionsService), so the client can never bypass a
 * clearance denial by skipping this endpoint.
 */
@Injectable()
export class ExamAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async validateAtCentre(dto: ValidateCentreAccessDto, centreId: string) {
    const exam = await this.prisma.exam.findUnique({ where: { id: dto.examId } });
    if (!exam) throw new NotFoundException('Examination not found.');

    const student = await this.prisma.student.findUnique({
      where: { studentIdentifier: dto.studentIdentifier.trim().toUpperCase() },
    });
    if (!student) throw new NotFoundException('No student found with this identifier.');

    // The selection is per the exam's PERIOD — one choice applies to every exam in the period.
    let period: { id: string; startsAt: Date; endsAt: Date } | null = null;
    if (exam.periodId) {
      period = await this.prisma.examPeriod.findUnique({
        where: { id: exam.periodId },
        select: { id: true, startsAt: true, endsAt: true },
      });
    }

    const examOfferedAtCentre = await this.isOfferedAtCentre(exam, centreId);
    const hasCompletedSession =
      (await this.prisma.examSession.findUnique({
        where: { examId_studentId: { examId: dto.examId, studentId: student.id } },
      })) !== null;

    const selection = period
      ? await this.prisma.studentCentreSelection.findUnique({
          where: { studentId_periodId: { studentId: student.id, periodId: period.id } },
        })
      : null;

    let decision = evaluateClearance({
      exam,
      studentActive: student.status === 'ACTIVE',
      examOfferedAtCentre,
      hasCompletedSession,
      selection,
      centreId,
    });

    // Section 96.1 — a candidate at a centre who never selected a centre may
    // pick THIS centre while the period is current (day-of selection), instead
    // of being bounced back to the portal. Re-evaluate after writing it.
    if (decision.code === 'SELECTION_MISSING' && period && isSelectionWindowOpen(period)) {
      await this.prisma.studentCentreSelection.upsert({
        where: { studentId_periodId: { studentId: student.id, periodId: period.id } },
        update: { centreId },
        create: { studentId: student.id, periodId: period.id, centreId },
      });
      decision = { code: 'CLEARED' };
    }

    // On a mismatch, tell the centre admin WHERE the student is meant to write.
    const expectedCentre =
      decision.code === 'SELECTION_MISMATCH'
        ? await this.prisma.centre.findUnique({
            where: { id: decision.expectedCentreId },
            select: { id: true, centreId: true, name: true, city: true, state: true },
          })
        : null;

    return {
      cleared: decision.code === 'CLEARED',
      code: decision.code,
      message: CLEARANCE_MESSAGES[decision.code],
      ...(decision.code === 'SELECTION_MISMATCH' ? { expectedCentreId: decision.expectedCentreId, expectedCentre } : {}),
      student: {
        id: student.id,
        studentIdentifier: student.studentIdentifier,
        name: student.name,
      },
      exam: { id: exam.id, code: exam.code, name: exam.name },
    };
  }

  /** Exams the centre hosts that are currently schedulable/writable — for the centre-facing exam picker. */
  async listCentreExams(centreId: string) {
    const writable: ExamStatus[] = [ExamStatus.SCHEDULED, ExamStatus.LIVE];
    const links = await this.prisma.examCentre.findMany({
      where: { centreId, enabled: true, exam: { status: { in: writable } } },
      include: { exam: { include: { _count: { select: { examQuestions: true } } } } },
      orderBy: { exam: { scheduledStartAt: 'asc' } },
    });
    // ALL_ACTIVE_CENTRES exams have no per-centre link (that's the point) —
    // surface them for every authenticated centre too (spec section 28).
    const allActiveExams = await this.prisma.exam.findMany({
      where: { availabilityMode: 'ALL_ACTIVE_CENTRES', status: { in: writable } },
      include: { _count: { select: { examQuestions: true } } },
    });

    const seen = new Set<string>();
    const linked = links.map((link) => ({ examId: link.examId, capacity: link.capacity, exam: link.exam }));
    const open = allActiveExams.map((exam) => ({ examId: exam.id, capacity: null, exam }));
    const merged = [...linked, ...open].filter((entry) => {
      if (seen.has(entry.examId)) return false;
      seen.add(entry.examId);
      return true;
    });

    return merged.sort(
      (a, b) => a.exam.scheduledStartAt.getTime() - b.exam.scheduledStartAt.getTime(),
    );
  }

  /** ACTIVE centres in a state — powers the student's state → centre picker (spec section 96.1). */
  async listCentresForStudents(state?: string) {
    return this.prisma.centre.findMany({
      where: {
        status: 'ACTIVE',
        ...(state ? { state } : {}),
      },
      select: { id: true, centreId: true, name: true, city: true, state: true, declaredCapacity: true },
      orderBy: [{ state: 'asc' }, { city: 'asc' }],
    });
  }

  /** Exams a student may write/see (spec sections 28, 74) with their per-period selection state. */
  async availableForStudent(studentId: string) {
    const exams = await this.prisma.exam.findMany({
      where: { status: { in: [ExamStatus.SCHEDULED, ExamStatus.LIVE] } },
      include: { _count: { select: { examQuestions: true } } },
      orderBy: { scheduledStartAt: 'asc' },
    });

    const periodIds = [...new Set(exams.map((exam) => exam.periodId).filter((id): id is string => Boolean(id)))];
    const periods = periodIds.length
      ? await this.prisma.examPeriod.findMany({ where: { id: { in: periodIds } } })
      : [];
    const periodById = new Map(periods.map((period) => [period.id, period]));

    const selections = await this.prisma.studentCentreSelection.findMany({
      where: { studentId, periodId: { in: periodIds } },
      include: { centre: { select: { id: true, name: true, city: true, state: true } } },
    });
    const selectionByPeriod = new Map(selections.map((selection) => [selection.periodId, selection]));

    const homePreferences = periodIds.length
      ? await this.prisma.studentHomePreference.findMany({
          where: { studentId, periodId: { in: periodIds } },
          select: { id: true, periodId: true, note: true },
        })
      : [];
    const homeByPeriod = new Map(homePreferences.map((pref) => [pref.periodId, pref]));

    return exams.map((exam) => {
      const period = exam.periodId ? (periodById.get(exam.periodId) ?? null) : null;
      const selection = exam.periodId ? (selectionByPeriod.get(exam.periodId) ?? null) : null;
      const homePreference = exam.periodId ? (homeByPeriod.get(exam.periodId) ?? null) : null;
      return {
        id: exam.id,
        code: exam.code,
        name: exam.name,
        scheduledStartAt: exam.scheduledStartAt,
        scheduledEndAt: exam.scheduledEndAt,
        durationSeconds: exam.durationSeconds,
        instructions: exam.instructions,
        status: exam.status,
        questionCount: exam._count.examQuestions,
        periodId: exam.periodId,
        period: period
          ? { id: period.id, name: period.name, startsAt: period.startsAt, endsAt: period.endsAt }
          : null,
        selectionWindowOpen: period ? isSelectionWindowOpen(period) : false,
        bypassCentreClearance: exam.bypassCentreClearance,
        selection: selection ? { centreId: selection.centreId, source: selection.source, centre: selection.centre } : null,
        preference: selection ? 'CENTRE' : homePreference ? 'HOME' : 'UNDECIDED',
      };
    });
  }

  private async isOfferedAtCentre(
    exam: { id: string; availabilityMode: string },
    centreId: string,
  ): Promise<boolean> {
    if (exam.availabilityMode === 'ALL_ACTIVE_CENTRES') {
      const centre = await this.prisma.centre.findUnique({ where: { id: centreId } });
      return centre?.status === 'ACTIVE';
    }
    const link = await this.prisma.examCentre.findUnique({ where: { examId_centreId: { examId: exam.id, centreId } } });
    return Boolean(link?.enabled);
  }
}
