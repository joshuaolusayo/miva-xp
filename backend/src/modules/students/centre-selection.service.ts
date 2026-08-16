import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CentreStatus, StudentCentreSelectionSource } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { isSelectionWindowOpen } from './utils/centre-selection.util';
import { AssignStudentCentreDto } from './dto/assign-student-centre.dto';
import { DeclareHomePreferenceDto } from './dto/declare-home-preference.dto';
import { SelectStudentCentreDto } from './dto/select-student-centre.dto';

/**
 * Owns the per-period centre selection (spec section 96):
 *  - admin-mediated reassignment (96.3) — requires a recorded reason; always
 *    allowed, and locks the student out of further self-service changes;
 *  - student self-selection (96.1) — one selection per PERIOD: only while the
 *    period is current AND the selection is not already admin-owned.
 */
@Injectable()
export class CentreSelectionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin/Super Admin override (spec 73 + 96.3): reason is mandatory, source becomes ADMIN_REASSIGNED. */
  async adminReassign(studentId: string, dto: AssignStudentCentreDto): Promise<unknown> {
    const student = await this.prisma.student.findUnique({ where: { id: studentId } });
    if (!student) throw new NotFoundException('Student not found.');

    const period = await this.prisma.examPeriod.findUnique({ where: { id: dto.periodId } });
    if (!period) throw new NotFoundException('Exam period not found.');

    await this.ensureActiveCentre(dto.centreId);

    return this.prisma.studentCentreSelection.upsert({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
      update: {
        centreId: dto.centreId,
        source: StudentCentreSelectionSource.ADMIN_REASSIGNED,
        reassignedReason: dto.reason.trim(),
        reassignedAt: new Date(),
      },
      create: {
        studentId,
        periodId: dto.periodId,
        centreId: dto.centreId,
        source: StudentCentreSelectionSource.ADMIN_REASSIGNED,
        reassignedReason: dto.reason.trim(),
        reassignedAt: new Date(),
      },
      include: { centre: { select: { id: true, centreId: true, name: true } } },
    });
  }

  /** Student self-selection (spec 96.1) — period-gated; admin-assigned selections are immutable by the student. */
  async studentSelect(studentId: string, dto: SelectStudentCentreDto): Promise<unknown> {
    const period = await this.prisma.examPeriod.findUnique({ where: { id: dto.periodId } });
    if (!period) throw new NotFoundException('Exam period not found.');

    if (!isSelectionWindowOpen(period)) {
      throw new ForbiddenException(
        'The selection window for this exam period is closed. Contact your platform administrator to change centres.',
      );
    }

    await this.ensureActiveCentre(dto.centreId);

    const existing = await this.prisma.studentCentreSelection.findUnique({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
    });
    if (existing) {
      throw new ForbiddenException(
        existing.source === StudentCentreSelectionSource.ADMIN_REASSIGNED
          ? 'Your centre was assigned by an administrator. Contact your platform administrator to change it.'
          : 'You have already selected a writing centre for this period. Contact your platform administrator to change it.',
      );
    }

    const homePreference = await this.prisma.studentHomePreference.findUnique({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
    });
    if (homePreference) {
      throw new ForbiddenException(
        'You have already declared that you will write from home for this period. Contact your platform administrator to change it.',
      );
    }

    return this.prisma.studentCentreSelection.upsert({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
      update: { centreId: dto.centreId, source: StudentCentreSelectionSource.SELF_SELECTED },
      create: { studentId, periodId: dto.periodId, centreId: dto.centreId },
      include: { centre: { select: { id: true, centreId: true, name: true } } },
    });
  }

  /** The selection row (if any) for a student × period, with the window state for UI hints. */
  async getSelectionForPeriod(studentId: string, periodId: string) {
    const [period, selection, homePreference] = await this.prisma.$transaction([
      this.prisma.examPeriod.findUnique({ where: { id: periodId } }),
      this.prisma.studentCentreSelection.findUnique({
        where: { studentId_periodId: { studentId, periodId } },
        include: { centre: { select: { id: true, centreId: true, name: true, city: true, state: true } } },
      }),
      this.prisma.studentHomePreference.findUnique({
        where: { studentId_periodId: { studentId, periodId } },
        select: { id: true, note: true, createdAt: true },
      }),
    ]);
    if (!period) throw new NotFoundException('Exam period not found.');

    return {
      periodId,
      selection,
      homePreference,
      mode: this.resolveWritingMode(selection, homePreference),
      windowOpen: isSelectionWindowOpen(period),
    };
  }

  /**
   * The "write from home" declaration (a pending task alongside centre
   * selection). One location decision per period: mutually exclusive with a
   * centre selection, only valid while the window is open, and immutable by
   * the student once made. Powers remote ExamSession starts (locationType
   * REMOTE) — see ExamSessionsService.start.
   */
  async declareHome(studentId: string, dto: DeclareHomePreferenceDto): Promise<unknown> {
    const period = await this.prisma.examPeriod.findUnique({ where: { id: dto.periodId } });
    if (!period) throw new NotFoundException('Exam period not found.');

    if (!isSelectionWindowOpen(period)) {
      throw new ForbiddenException(
        'The selection window for this exam period is closed. Contact your platform administrator to change where you write.',
      );
    }

    const existing = await this.prisma.studentCentreSelection.findUnique({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
    });
    if (existing) {
      throw new ForbiddenException(
        'You have already chosen a writing centre for this period. Contact your platform administrator to change it.',
      );
    }

    return this.prisma.studentHomePreference.upsert({
      where: { studentId_periodId: { studentId, periodId: dto.periodId } },
      update: { note: dto.note?.trim() || null },
      create: { studentId, periodId: dto.periodId, note: dto.note?.trim() || null },
      select: { id: true, periodId: true, note: true, createdAt: true },
    });
  }

  /** Where this student will write for a period — a centre selection always wins over a home declaration. */
  private resolveWritingMode(
    selection: { id: string } | null,
    homePreference: { id: string } | null,
  ): 'CENTRE' | 'HOME' | 'UNDECIDED' {
    if (selection) return 'CENTRE';
    if (homePreference) return 'HOME';
    return 'UNDECIDED';
  }

  /** All selections for a student, keyed by period, for the student's "where am I writing?" view. */
  async listSelectionsForStudent(studentId: string) {
    return this.prisma.studentCentreSelection.findMany({
      where: { studentId },
      include: {
        period: { select: { id: true, name: true, startsAt: true, endsAt: true } },
        centre: { select: { id: true, centreId: true, name: true, city: true, state: true } },
      },
      orderBy: { selectedAt: 'desc' },
    });
  }

  /** A selection must target a registered, ACTIVE centre — exam-level availability is enforced separately at clearance. */
  private async ensureActiveCentre(centreId: string): Promise<void> {
    const centre = await this.prisma.centre.findUnique({ where: { id: centreId } });
    if (!centre || centre.status !== CentreStatus.ACTIVE) {
      throw new BadRequestException('This centre is not active.');
    }
  }
}
