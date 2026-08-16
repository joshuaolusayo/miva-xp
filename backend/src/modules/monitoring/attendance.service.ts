import { Injectable, NotFoundException } from '@nestjs/common';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

const STATUS_ORDER: ExamSessionStatus[] = [
  ExamSessionStatus.IN_PROGRESS,
  ExamSessionStatus.SUBMITTED,
  ExamSessionStatus.TIME_EXPIRED,
  ExamSessionStatus.DISCONNECTED,
  ExamSessionStatus.ABANDONED,
  ExamSessionStatus.TERMINATED,
];

interface StatusCounts {
  inProgress: number;
  submitted: number;
  timeExpired: number;
  otherTerminal: number;
}

export interface CentreAttendanceRow {
  centre: { id: string; centreId: string; name: string; state: string } | null;
  registered: number;
  started: number;
  inProgress: number;
  submitted: number;
  timeExpired: number;
  otherTerminal: number;
  absent: number;
}

export interface ExamAttendance {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: Date; scheduledEndAt: Date };
  registered: number;
  started: number;
  inProgress: number;
  submitted: number;
  timeExpired: number;
  otherTerminal: number;
  absent: number;
  byCentre: CentreAttendanceRow[];
}

/**
 * Attendance is deliberately DERIVED from `ExamSession` (spec section 3.7 /
 * 32) — there is no independent attendance table. `ExamSession` rows are
 * written transactionally at session start, so every attendance figure here
 * is exactly as authoritative as the sessions themselves. "Registered" for an
 * exam is the per-period centre selection for the exam's `ExamPeriod`
 * (`student_centre_selections`) UNION any sessions for the exam — since the
 * per-period rework (migration `20260816140000_exam_period_centre_selection`)
 * there is no per-exam enrolment row to join on. Read-only module; all
 * queries run against the typed Prisma client.
 */
@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getExamAttendance(examId: string): Promise<ExamAttendance> {
    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        periodId: true,
      },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [byStatus, byCentreByStatus, byCentreRegistered, registered] = await Promise.all([
      this.prisma.examSession.groupBy({ by: ['status'], where: { examId }, _count: { _all: true } }),
      this.prisma.examSession.groupBy({ by: ['centreId', 'status'], where: { examId }, _count: { _all: true } }),
      this.registeredByCentre(examId, exam.periodId),
      this.countRegisteredForExam(examId, exam.periodId),
    ]);

    const counts = this.namedCounts(byStatus);
    const started = counts.inProgress + counts.submitted + counts.timeExpired + counts.otherTerminal;
    const byCentre = await this.buildCentreRows(examId, byCentreByStatus, byCentreRegistered);

    return {
      exam,
      registered,
      ...counts,
      started,
      absent: Math.max(0, registered - started),
      byCentre,
    };
  }

  async getCentreAttendance(centreId: string, examId?: string): Promise<{
    centre: { id: string; centreId: string; name: string; state: string; city: string };
    sessions: { total: number; inProgress: number; submitted: number; timeExpired: number; otherTerminal: number };
    byExam: { exam: { id: string; code: string; name: string; status: string } | null; started: number; inProgress: number; submitted: number; timeExpired: number; otherTerminal: number }[];
  }> {
    const centre = await this.prisma.centre.findUnique({
      where: { id: centreId },
      select: { id: true, centreId: true, name: true, state: true, city: true },
    });
    if (!centre) throw new NotFoundException('Centre not found.');

    const sessionWhere = { centreId, ...(examId ? { examId } : {}) };

    const [byStatus, byExamByStatus] = await Promise.all([
      this.prisma.examSession.groupBy({ by: ['status'], where: sessionWhere, _count: { _all: true } }),
      this.prisma.examSession.groupBy({ by: ['examId', 'status'], where: sessionWhere, _count: { _all: true } }),
    ]);

    const counts = this.namedCounts(byStatus);

    const examIds = [...new Set(byExamByStatus.map((r) => r.examId))];
    const exams = examIds.length
      ? await this.prisma.exam.findMany({
          where: { id: { in: examIds } },
          select: { id: true, code: true, name: true, status: true },
        })
      : [];

    const examLookup = new Map(exams.map((e) => [e.id, e]));
    const perExam = new Map<string, StatusCounts>();
    for (const row of byExamByStatus) {
      const bucket = perExam.get(row.examId) ?? this.namedCounts([]);
      this.addToBucket(bucket, row.status, row._count._all);
      perExam.set(row.examId, bucket);
    }

    const byExam = [...perExam.entries()]
      .map(([examIdValue, c]) => ({
        exam: examLookup.get(examIdValue) ?? null,
        started: c.inProgress + c.submitted + c.timeExpired + c.otherTerminal,
        inProgress: c.inProgress,
        submitted: c.submitted,
        timeExpired: c.timeExpired,
        otherTerminal: c.otherTerminal,
      }))
      .sort((a, b) => (a.exam?.code ?? '').localeCompare(b.exam?.code ?? ''));

    return {
      centre,
      sessions: {
        total: counts.inProgress + counts.submitted + counts.timeExpired + counts.otherTerminal,
        inProgress: counts.inProgress,
        submitted: counts.submitted,
        timeExpired: counts.timeExpired,
        otherTerminal: counts.otherTerminal,
      },
      byExam,
    };
  }

  /** Registered = distinct students who selected a centre for the exam's period OR have a session for it (there is no separate enrolment table). */
  private async registeredByCentre(examId: string, periodId: string | null): Promise<{ centreId: string; n: number }[]> {
    return this.prisma.$queryRaw<{ centreId: string; n: number }[]>`
      SELECT centre_id AS "centreId", COUNT(*)::int AS n
      FROM (
        SELECT scs.centre_id, scs.student_id
        FROM student_centre_selections scs
        WHERE scs.period_id = ${periodId}
        UNION
        SELECT centre_id, student_id FROM exam_sessions WHERE exam_id = ${examId} AND centre_id IS NOT NULL
      ) t GROUP BY centre_id`;
  }

  private async countRegisteredForExam(examId: string, periodId: string | null): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n
      FROM (
        SELECT scs.student_id
        FROM student_centre_selections scs
        WHERE scs.period_id = ${periodId}
        UNION
        SELECT student_id FROM exam_sessions WHERE exam_id = ${examId}
      ) t`;
    return row?.n ?? 0;
  }

  private async buildCentreRows(
    examId: string,
    byCentreByStatus: { centreId: string | null; status: ExamSessionStatus; _count: { _all: number } }[],
    byCentreRegistered: { centreId: string; n: number }[],
  ): Promise<CentreAttendanceRow[]> {
    const REMOTE_BUCKET = '__remote__';
    const perCentre = new Map<string, StatusCounts>();
    for (const row of byCentreByStatus) {
      const key = row.centreId ?? REMOTE_BUCKET;
      const bucket = perCentre.get(key) ?? this.namedCounts([]);
      this.addToBucket(bucket, row.status, row._count._all);
      perCentre.set(key, bucket);
    }

    const centreIds = [...new Set([...perCentre.keys(), ...byCentreRegistered.map((r) => r.centreId)])].filter(
      (id) => id !== REMOTE_BUCKET,
    );
    const centres = centreIds.length
      ? await this.prisma.centre.findMany({
          where: { id: { in: centreIds } },
          select: { id: true, centreId: true, name: true, state: true },
        })
      : [];
    const centreLookup = new Map(centres.map((c) => [c.id, c]));
    const registeredLookup = new Map(byCentreRegistered.map((r) => [r.centreId, r.n]));

    return [...perCentre.entries()]
      .map(([centreIdValue, c]) => {
        const started = c.inProgress + c.submitted + c.timeExpired + c.otherTerminal;
        const registered =
          centreIdValue === REMOTE_BUCKET ? Math.max(started, registeredLookup.get(REMOTE_BUCKET) ?? 0) : (registeredLookup.get(centreIdValue) ?? 0);
        return {
          centre: centreIdValue === REMOTE_BUCKET ? null : (centreLookup.get(centreIdValue) ?? null),
          registered,
          started,
          inProgress: c.inProgress,
          submitted: c.submitted,
          timeExpired: c.timeExpired,
          otherTerminal: c.otherTerminal,
          absent: Math.max(0, registered - started),
        };
      })
      .sort((a, b) => (a.centre?.name ?? '').localeCompare(b.centre?.name ?? ''));
  }

  private namedCounts(rows: { status: ExamSessionStatus; _count: { _all: number } }[]): StatusCounts {
    const counts: Record<ExamSessionStatus, number> = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<
      ExamSessionStatus,
      number
    >;
    for (const row of rows) counts[row.status] += row._count._all;
    return {
      inProgress: counts[ExamSessionStatus.IN_PROGRESS],
      submitted: counts[ExamSessionStatus.SUBMITTED],
      timeExpired: counts[ExamSessionStatus.TIME_EXPIRED],
      otherTerminal:
        counts[ExamSessionStatus.DISCONNECTED] +
        counts[ExamSessionStatus.ABANDONED] +
        counts[ExamSessionStatus.TERMINATED],
    };
  }

  private addToBucket(bucket: StatusCounts, status: ExamSessionStatus, n: number): void {
    if (status === ExamSessionStatus.IN_PROGRESS) bucket.inProgress += n;
    else if (status === ExamSessionStatus.SUBMITTED) bucket.submitted += n;
    else if (status === ExamSessionStatus.TIME_EXPIRED) bucket.timeExpired += n;
    else bucket.otherTerminal += n;
  }
}
