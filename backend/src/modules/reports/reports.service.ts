import { Injectable, NotFoundException } from '@nestjs/common';
import { ExamSessionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AttendanceService } from '@/modules/monitoring/attendance.service';
import { timelineStats } from './utils/timeline.util';
import {
  CentreAttendanceData,
  CentreUtilisationRow,
  ExamSummaryData,
  UniqueStudentsRow,
} from './report-data.types';

export interface DateRangeFilter {
  from?: Date;
  to?: Date;
}

export interface UtilisationFilters extends DateRangeFilter {
  state?: string;
  city?: string;
  /** CENTRE_ADMIN scoping — when present, only these centres are reported on. */
  centreIds?: string[];
}

export interface UniqueStudentsFilters extends DateRangeFilter {
  by: 'exam' | 'centre' | 'state' | 'date';
  examId?: string;
  centreId?: string;
  centreIds?: string[];
}

/**
 * Report data aggregation (spec sections 34-40). Attendance-heavy reports
 * reuse AttendanceService (single source of truth for derived attendance);
 * utilisation and unique-student queries are unique to reporting.
 *
 * All methods return plain JSON-safe data shapes (see report-data.types.ts)
 * consumed by both the /reports data endpoints and the export pipeline.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendanceService: AttendanceService,
  ) {}

  async examSummary(examId: string): Promise<ExamSummaryData> {
    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        passMark: true,
        maxScore: true,
      },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [attendance, byStatus, sessions] = await Promise.all([
      this.attendanceService.getExamAttendance(examId),
      this.prisma.examSession.groupBy({ by: ['status'], where: { examId }, _count: { _all: true } }),
      this.prisma.examSession.findMany({ where: { examId }, select: { score: true }, orderBy: { startedAt: 'asc' } }),
    ]);

    const statusCounts = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Partial<
      Record<ExamSessionStatus, number>
    >;
    const scored = sessions.filter((s) => s.score !== null);
    const passed = scored.filter((s) => (s.score ?? 0) >= (exam.passMark ?? 0));

    return {
      exam,
      summary: {
        registered: attendance.registered,
        started: attendance.started,
        inProgress: statusCounts[ExamSessionStatus.IN_PROGRESS] ?? 0,
        submitted: statusCounts[ExamSessionStatus.SUBMITTED] ?? 0,
        timeExpired: statusCounts[ExamSessionStatus.TIME_EXPIRED] ?? 0,
        disconnected: statusCounts[ExamSessionStatus.DISCONNECTED] ?? 0,
        abandoned: statusCounts[ExamSessionStatus.ABANDONED] ?? 0,
        terminated: statusCounts[ExamSessionStatus.TERMINATED] ?? 0,
        absent: attendance.absent,
      },
      performance: {
        scored: scored.length,
        averageScore: scored.length
          ? Math.round((scored.reduce((sum, s) => sum + (s.score ?? 0), 0) / scored.length) * 100) / 100
          : null,
        passMark: exam.passMark,
        passed: passed.length,
        failed: exam.passMark !== null ? scored.length - passed.length : null,
        passRate:
          exam.passMark !== null && scored.length > 0 ? Math.round((passed.length / scored.length) * 100) : null,
      },
      byCentre: attendance.byCentre.map((c) => ({
        centre: c.centre,
        registered: c.registered,
        started: c.started,
        inProgress: c.inProgress,
        submitted: c.submitted,
        timeExpired: c.timeExpired,
        absent: c.absent,
      })),
    };
  }

  async centreAttendance(centreId: string, examId?: string): Promise<CentreAttendanceData> {
    const data = await this.attendanceService.getCentreAttendance(centreId, examId);
    return { centre: data.centre, sessions: data.sessions, byExam: data.byExam };
  }

  async centreUtilisation(
    filters: UtilisationFilters,
  ): Promise<{ items: CentreUtilisationRow[]; total: number }> {
    const { from, to, state, city, centreIds } = filters;
    const window = this.resolveWindow(from, to);

    const centreWhere: Prisma.CentreWhereInput = {
      ...(state ? { state } : {}),
      ...(city ? { city } : {}),
      ...(centreIds ? { id: { in: centreIds } } : {}),
    };
    const centres = await this.prisma.centre.findMany({
      where: centreWhere,
      select: {
        id: true,
        centreId: true,
        name: true,
        state: true,
        city: true,
        status: true,
        declaredCapacity: true,
        maxConcurrentDevices: true,
        _count: { select: { devices: true } },
      },
      orderBy: [{ state: 'asc' }, { name: 'asc' }],
    });
    if (centres.length === 0) return { items: [], total: 0 };

    const centreIdList = centres.map((c) => c.id);
    const [deviceSessions, examSessions] = await Promise.all([
      this.prisma.deviceSession.findMany({
        where: { centreId: { in: centreIdList }, connectedAt: { lt: window.to } },
        select: { centreId: true, connectedAt: true, disconnectedAt: true },
      }),
      this.prisma.examSession.findMany({
        where: { centreId: { in: centreIdList }, startedAt: { lt: window.to } },
        select: { centreId: true, startedAt: true, endedAt: true, studentId: true },
      }),
    ]);

    const deviceByCentre = new Map<string, { start: Date; end: Date | null }[]>();
    for (const ds of deviceSessions) {
      const list = deviceByCentre.get(ds.centreId) ?? [];
      list.push({ start: ds.connectedAt, end: ds.disconnectedAt });
      deviceByCentre.set(ds.centreId, list);
    }
    const sessionByCentre = new Map<string, typeof examSessions>();
    for (const s of examSessions) {
      const list = sessionByCentre.get(s.centreId ?? '') ?? [];
      list.push(s);
      sessionByCentre.set(s.centreId ?? '', list);
    }

    const items = centres.map((centre) => {
      const deviceStats = timelineStats(deviceByCentre.get(centre.id) ?? [], window.from, window.to);
      const examStats = timelineStats(
        (sessionByCentre.get(centre.id) ?? []).map((s) => ({ start: s.startedAt, end: s.endedAt })),
        window.from,
        window.to,
      );
      const centreSessions = sessionByCentre.get(centre.id) ?? [];
      const uniqueStudents = new Set(centreSessions.map((s) => s.studentId)).size;

      return {
        centre: {
          id: centre.id,
          centreId: centre.centreId,
          name: centre.name,
          state: centre.state,
          city: centre.city,
          status: centre.status,
        },
        declaredCapacity: centre.declaredCapacity,
        maxConcurrentDevices: centre.maxConcurrentDevices,
        registeredDevices: centre._count.devices,
        peakOnlineDevices: deviceStats.peak,
        averageOnlineDevices: Math.round(deviceStats.average * 100) / 100,
        peakInExamDevices: examStats.peak,
        totalSessions: centreSessions.length,
        uniqueStudents,
        utilisationPercent:
          centre.declaredCapacity > 0 ? Math.round((deviceStats.peak / centre.declaredCapacity) * 100) : null,
      };
    });

    return { items, total: items.length };
  }

  async uniqueStudents(filters: UniqueStudentsFilters): Promise<{ by: string; items: UniqueStudentsRow[] }> {
    const { by, examId, centreId, centreIds, from, to } = filters;
    const where: Prisma.Sql[] = [];
    if (examId) where.push(Prisma.sql`s.exam_id = ${examId}`);
    if (centreId) where.push(Prisma.sql`s.centre_id = ${centreId}`);
    if (centreIds && !centreId) where.push(Prisma.sql`s.centre_id IN (${Prisma.join(centreIds)})`);
    if (from) where.push(Prisma.sql`s.started_at >= ${from}`);
    if (to) where.push(Prisma.sql`s.started_at < ${to}`);
    const whereSql = where.length ? Prisma.sql`WHERE ${Prisma.join(where, ' AND ')}` : Prisma.empty;

    let rows: UniqueStudentsRow[];
    if (by === 'exam') {
      const raw = await this.prisma.$queryRaw<
        { examId: string; code: string; name: string; uniqueStudents: number }[]
      >`SELECT e.id AS "examId", e.code, e.name, COUNT(DISTINCT s.student_id)::int AS "uniqueStudents"
        FROM exam_sessions s JOIN exams e ON e.id = s.exam_id ${whereSql}
        GROUP BY e.id, e.code, e.name ORDER BY e.code`;
      rows = raw.map((r) => ({ key: r.examId, label: `${r.code} — ${r.name}`, uniqueStudents: r.uniqueStudents }));
    } else if (by === 'centre') {
      const raw = await this.prisma.$queryRaw<
        { centreId: string; centreCode: string; name: string; uniqueStudents: number }[]
      >`SELECT c.id AS "centreId", c.centre_id AS "centreCode", c.name,
        COUNT(DISTINCT s.student_id)::int AS "uniqueStudents"
        FROM exam_sessions s JOIN centres c ON c.id = s.centre_id ${whereSql}
        GROUP BY c.id, c.centre_id, c.name ORDER BY c.name`;
      rows = raw.map((r) => ({ key: r.centreId, label: `${r.centreCode} — ${r.name}`, uniqueStudents: r.uniqueStudents }));
    } else if (by === 'state') {
      const raw = await this.prisma.$queryRaw<{ state: string; uniqueStudents: number }[]>`
        SELECT c.state, COUNT(DISTINCT s.student_id)::int AS "uniqueStudents"
        FROM exam_sessions s JOIN centres c ON c.id = s.centre_id ${whereSql}
        GROUP BY c.state ORDER BY c.state`;
      rows = raw.map((r) => ({ key: r.state, label: r.state, uniqueStudents: r.uniqueStudents }));
    } else {
      const raw = await this.prisma.$queryRaw<{ date: Date; uniqueStudents: number }[]>`
        SELECT s.started_at::date AS "date", COUNT(DISTINCT s.student_id)::int AS "uniqueStudents"
        FROM exam_sessions s ${whereSql} GROUP BY 1 ORDER BY 1`;
      rows = raw.map((r) => ({
        key: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
        label: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
        uniqueStudents: r.uniqueStudents,
      }));
    }

    return { by, items: rows };
  }

  /** Default window: everything from the beginning of time to now. */
  private resolveWindow(from?: Date, to?: Date): { from: Date; to: Date } {
    return { from: from ?? new Date(0), to: to ?? new Date() };
  }
}
