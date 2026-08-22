import { Injectable, NotFoundException } from '@nestjs/common';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

/** Session statuses plus the derived "never showed up" bucket. */
export const ROSTER_STATUSES = { ...ExamSessionStatus, ABSENT: 'ABSENT' } as const;
export type RosterStatus = (typeof ROSTER_STATUSES)[keyof typeof ROSTER_STATUSES];

/** Writing candidates first, finished next, never-arrived last. */
const STATUS_PRIORITY: Record<RosterStatus, number> = {
  [ExamSessionStatus.IN_PROGRESS]: 0,
  [ExamSessionStatus.SUBMITTED]: 1,
  [ExamSessionStatus.TIME_EXPIRED]: 2,
  [ExamSessionStatus.DISCONNECTED]: 3,
  [ExamSessionStatus.ABANDONED]: 4,
  [ExamSessionStatus.TERMINATED]: 5,
  ABSENT: 6,
};

const OTHER_TERMINAL_STATUSES: ReadonlySet<string> = new Set<string>([
  ExamSessionStatus.DISCONNECTED,
  ExamSessionStatus.ABANDONED,
  ExamSessionStatus.TERMINATED,
]);

export interface StudentRosterRow {
  student: { id: string; studentIdentifier: string; name: string };
  centre: { id: string; centreId: string; name: string } | null;
  status: RosterStatus;
  startedAt: Date | null;
  expectedEndAt: Date | null;
  endedAt: Date | null;
  score: number | null;
  deviceIdentifier: string | null;
}

export interface ExamStudentRoster {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: Date; scheduledEndAt: Date };
  /** Counts over the centre-filtered roster BEFORE any status filter is applied. */
  counts: { total: number; writingNow: number; submitted: number; timeExpired: number; otherTerminal: number; absent: number };
  items: StudentRosterRow[];
}

/**
 * Per-STUDENT attendance roster for one examination — the person-level view
 * behind the aggregate counts in AttendanceService (same derivation rules:
 * registered = period centre selections UNION exam sessions, spec section
 * 3.7/32; there is no independent attendance table). Split out of
 * AttendanceService to keep each file focused (row assembly vs aggregates).
 */
@Injectable()
export class AttendanceRosterService {
  constructor(private readonly prisma: PrismaService) {}

  async getExamStudentRoster(
    examId: string,
    filters: { centreId?: string; status?: RosterStatus } = {},
  ): Promise<ExamStudentRoster> {
    const { centreId, status } = filters;

    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, code: true, name: true, status: true, scheduledStartAt: true, scheduledEndAt: true, periodId: true },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [sessions, selections] = await Promise.all([
      this.prisma.examSession.findMany({
        where: { examId, ...(centreId ? { centreId } : {}) },
        select: {
          status: true,
          startedAt: true,
          expectedEndAt: true,
          endedAt: true,
          score: true,
          student: { select: { id: true, studentIdentifier: true, name: true } },
          centre: { select: { id: true, centreId: true, name: true } },
          deviceSession: { select: { device: { select: { deviceIdentifier: true } } } },
        },
      }),
      // Registered-but-absent candidates come from the PERIOD-level centre
      // selections (one per student per period) minus anyone who already has
      // a session row for THIS exam.
      exam.periodId
        ? this.prisma.studentCentreSelection.findMany({
            where: { periodId: exam.periodId, ...(centreId ? { centreId } : {}) },
            select: {
              centreId: true,
              student: { select: { id: true, studentIdentifier: true, name: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const centres = await this.resolveCentres([
      ...sessions.map((s) => ({ id: s.centre?.id ?? null })),
      ...selections.map((s) => ({ id: s.centreId })),
    ]);
    const centreLookup = new Map(centres.map((c) => [c.id, c]));

    const sessionStudentIds = new Set(sessions.map((s) => s.student.id));
    const rows: StudentRosterRow[] = [
      ...sessions.map((s): StudentRosterRow => ({
        student: s.student,
        centre: s.centre ? centreLookup.get(s.centre.id) ?? s.centre : null,
        status: s.status,
        startedAt: s.startedAt,
        expectedEndAt: s.expectedEndAt,
        endedAt: s.endedAt,
        score: s.score,
        deviceIdentifier: s.deviceSession?.device.deviceIdentifier ?? null,
      })),
      ...selections
        .filter((sel) => !sessionStudentIds.has(sel.student.id))
        .map((sel): StudentRosterRow => ({
          student: sel.student,
          centre: centreLookup.get(sel.centreId) ?? null,
          status: 'ABSENT',
          startedAt: null,
          expectedEndAt: null,
          endedAt: null,
          score: null,
          deviceIdentifier: null,
        })),
    ];

    const all = rows.filter((r) => r.status !== 'ABSENT');
    const counts = {
      total: rows.length,
      writingNow: all.filter((r) => r.status === ExamSessionStatus.IN_PROGRESS).length,
      submitted: all.filter((r) => r.status === ExamSessionStatus.SUBMITTED).length,
      timeExpired: all.filter((r) => r.status === ExamSessionStatus.TIME_EXPIRED).length,
      otherTerminal: all.filter((r) => OTHER_TERMINAL_STATUSES.has(r.status)).length,
      absent: rows.length - all.length,
    };

    const items = (status ? rows.filter((r) => r.status === status) : rows).sort(
      (a, b) =>
        STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
        a.student.name.localeCompare(b.student.name),
    );

    return {
      exam,
      counts,
      items,
    };
  }

  /**
   * Session rows carry their centre inline; selection rows carry only a
   * centreId — batch-load the display fields once instead of relying on
   * per-row includes for the latter.
   */
  private async resolveCentres(
    refs: { id: string | null }[],
  ): Promise<{ id: string; centreId: string; name: string }[]> {
    const ids = [...new Set(refs.map((r) => r.id))].filter((id): id is string => Boolean(id));
    if (!ids.length) return [];
    return this.prisma.centre.findMany({
      where: { id: { in: ids } },
      select: { id: true, centreId: true, name: true },
    });
  }
}
