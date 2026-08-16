import { Injectable, NotFoundException } from '@nestjs/common';
import { DeviceStatus, ExamSessionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AttendanceService } from './attendance.service';

const LIVE_EXAM_STATUSES = ['LIVE', 'PAUSED'] as const;

const AVAILABLE_DEVICE_STATUSES: DeviceStatus[] = [
  DeviceStatus.ONLINE,
  DeviceStatus.IDLE,
  DeviceStatus.CONNECTING,
];
const CONNECTED_DEVICE_STATUSES: DeviceStatus[] = [...AVAILABLE_DEVICE_STATUSES, DeviceStatus.IN_EXAMINATION];

/**
 * Read-only live monitoring views (spec sections 38-42): per-exam live
 * dashboards, the centre monitoring list, and per-centre drill-down. Device
 * numbers here are derived from Device rows exactly like the DevicesModule
 * summaries — "available" is connected-but-free, "online" includes devices
 * currently in an examination.
 */
@Injectable()
export class MonitoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendanceService: AttendanceService,
  ) {}

  async getLiveExams(): Promise<{
    exam: { id: string; code: string; name: string; status: string; scheduledStartAt: Date; scheduledEndAt: Date };
    registered: number;
    started: number;
    inProgress: number;
    submitted: number;
    timeExpired: number;
    absent: number;
    activeCentres: number;
    devicesInUse: number;
    onlineDevices: number;
  }[]> {
    const exams = await this.prisma.exam.findMany({
      where: {
        OR: [
          { status: { in: [...LIVE_EXAM_STATUSES] } },
          // A non-LIVE exam (e.g. still SCHEDULED) must still appear the
          // moment someone is actually writing it — operators watch reality.
          { examSessions: { some: { status: ExamSessionStatus.IN_PROGRESS } } },
        ],
      },
      select: { id: true, code: true, name: true, status: true, scheduledStartAt: true, scheduledEndAt: true },
      orderBy: { scheduledStartAt: 'asc' },
    });
    if (!exams.length) return [];

    const examIds = exams.map((e) => e.id);

    const [byStatus, byCentreByExam, registeredByExam] = await Promise.all([
      this.prisma.examSession.groupBy({
        by: ['examId', 'status'],
        where: { examId: { in: examIds } },
        _count: { _all: true },
      }),
      this.prisma.examSession.groupBy({
        by: ['examId', 'centreId'],
        where: { examId: { in: examIds }, status: ExamSessionStatus.IN_PROGRESS },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<{ examId: string; n: number }[]>`
        SELECT exam_id AS "examId", COUNT(*)::int AS n
        FROM (
          SELECT e.id AS exam_id, scs.student_id
          FROM exams e
          JOIN student_centre_selections scs ON scs.period_id = e.period_id
          WHERE e.id IN (${Prisma.join(examIds)})
          UNION
          SELECT exam_id, student_id FROM exam_sessions WHERE exam_id IN (${Prisma.join(examIds)})
        ) t GROUP BY exam_id`,
    ]);

    const registeredLookup = new Map(registeredByExam.map((r) => [r.examId, r.n]));
    const statusByExam = new Map<string, Partial<Record<ExamSessionStatus, number>>>();
    for (const row of byStatus) {
      const bucket = statusByExam.get(row.examId) ?? {};
      bucket[row.status] = (bucket[row.status] ?? 0) + row._count._all;
      statusByExam.set(row.examId, bucket);
    }
    const centresByExam = new Map<string, Set<string>>();
    for (const row of byCentreByExam) {
      if (!row.centreId) continue;
      const set = centresByExam.get(row.examId) ?? new Set<string>();
      set.add(row.centreId);
      centresByExam.set(row.examId, set);
    }

    const rows = [];
    for (const exam of exams) {
      const status = statusByExam.get(exam.id) ?? {};
      const inProgress = status[ExamSessionStatus.IN_PROGRESS] ?? 0;
      const submitted = status[ExamSessionStatus.SUBMITTED] ?? 0;
      const timeExpired = status[ExamSessionStatus.TIME_EXPIRED] ?? 0;
      const otherTerminal =
        (status[ExamSessionStatus.DISCONNECTED] ?? 0) +
        (status[ExamSessionStatus.ABANDONED] ?? 0) +
        (status[ExamSessionStatus.TERMINATED] ?? 0);
      const started = inProgress + submitted + timeExpired + otherTerminal;
      const registered = registeredLookup.get(exam.id) ?? 0;
      const activeCentres = centresByExam.get(exam.id)?.size ?? 0;
      const { devicesInUse, onlineDevices } = activeCentres
        ? await this.deviceCountsForCentres([...centresByExam.get(exam.id)!])
        : { devicesInUse: 0, onlineDevices: 0 };

      rows.push({
        exam,
        registered,
        started,
        inProgress,
        submitted,
        timeExpired,
        absent: Math.max(0, registered - started),
        activeCentres,
        devicesInUse,
        onlineDevices,
      });
    }
    return rows;
  }

  async getExamMonitoring(examId: string): Promise<{
    exam: { id: string; code: string; name: string; status: string; scheduledStartAt: Date; scheduledEndAt: Date; availabilityMode: string };
    attendance: Awaited<ReturnType<AttendanceService['getExamAttendance']>>;
    devices: { onlineDevices: number; devicesInUse: number; available: number };
    liveSessions: {
      id: string;
      startedAt: Date;
      expectedEndAt: Date;
      student: { id: string; studentIdentifier: string; name: string };
      centre: { id: string; centreId: string; name: string } | null;
      deviceIdentifier: string | null;
    }[];
  }> {
    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        availabilityMode: true,
      },
    });
    if (!exam) throw new NotFoundException('Examination not found.');

    const [attendance, liveSessions] = await Promise.all([
      this.attendanceService.getExamAttendance(examId),
      this.prisma.examSession.findMany({
        where: { examId, status: ExamSessionStatus.IN_PROGRESS },
        select: {
          id: true,
          startedAt: true,
          expectedEndAt: true,
          student: { select: { id: true, studentIdentifier: true, name: true } },
          centre: { select: { id: true, centreId: true, name: true } },
          deviceSession: { select: { device: { select: { deviceIdentifier: true } } } },
        },
        orderBy: { startedAt: 'asc' },
      }),
    ]);

    const centreIds = attendance.byCentre.filter((c) => c.centre).map((c) => c.centre!.id);
    const devices = centreIds.length
      ? await this.deviceCountsForCentres(centreIds)
      : { devicesInUse: 0, onlineDevices: 0 };

    return {
      exam,
      attendance,
      devices: { ...devices, available: Math.max(0, devices.onlineDevices - devices.devicesInUse) },
      liveSessions: liveSessions.map((s) => ({
        id: s.id,
        startedAt: s.startedAt,
        expectedEndAt: s.expectedEndAt,
        student: s.student,
        centre: s.centre,
        deviceIdentifier: s.deviceSession?.device.deviceIdentifier ?? null,
      })),
    };
  }

  async getCentreMonitoringList(filters: { state?: string; city?: string; status?: string; centreIds?: string[] }): Promise<{
    items: {
      centre: { id: string; centreId: string; name: string; state: string; city: string; status: string };
      capacity: number;
      online: number;
      inExam: number;
      available: number;
      writingNow: number;
    }[];
    total: number;
  }> {
    const where: Prisma.CentreWhereInput = {
      ...(filters.centreIds ? { id: { in: filters.centreIds } } : {}),
      ...(filters.state ? { state: filters.state } : {}),
      ...(filters.city ? { city: filters.city } : {}),
      ...(filters.status ? { status: filters.status as Prisma.CentreWhereInput['status'] } : {}),
    };

    const [centres, deviceRows, sessionRows] = await Promise.all([
      this.prisma.centre.findMany({
        where,
        select: { id: true, centreId: true, name: true, state: true, city: true, status: true, declaredCapacity: true },
        orderBy: [{ state: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.device.groupBy({ by: ['centreId', 'status'], _count: { _all: true } }),
      this.prisma.examSession.groupBy({
        by: ['centreId'],
        where: { status: ExamSessionStatus.IN_PROGRESS },
        _count: { _all: true },
      }),
    ]);

    const allowedCentreIds = new Set(centres.map((c) => c.id));
    const perCentre = new Map<string, Partial<Record<DeviceStatus, number>>>();
    for (const row of deviceRows) {
      if (!allowedCentreIds.has(row.centreId)) continue;
      const bucket = perCentre.get(row.centreId) ?? {};
      bucket[row.status] = (bucket[row.status] ?? 0) + row._count._all;
      perCentre.set(row.centreId, bucket);
    }
    const writingNowByCentre = new Map(
      sessionRows
        .filter((r) => r.centreId !== null && allowedCentreIds.has(r.centreId))
        .map((r) => [r.centreId, r._count._all]),
    );

    const items = centres.map((c) => {
      const counts = perCentre.get(c.id) ?? {};
      const online = CONNECTED_DEVICE_STATUSES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
      const inExam = counts[DeviceStatus.IN_EXAMINATION] ?? 0;
      return {
        centre: c,
        capacity: c.declaredCapacity,
        online,
        inExam,
        available: Math.max(0, online - inExam),
        writingNow: writingNowByCentre.get(c.id) ?? 0,
      };
    });

    return { items, total: items.length };
  }

  async getCentreMonitoring(centreId: string): Promise<{
    centre: {
      id: string;
      centreId: string;
      name: string;
      state: string;
      city: string;
      address: string;
      contactName: string;
      contactPhone: string;
      contactEmail: string;
      declaredCapacity: number;
      maxConcurrentDevices: number;
      status: string;
    };
    devices: { online: number; inExam: number; available: number };
    liveSessions: {
      id: string;
      startedAt: Date;
      expectedEndAt: Date;
      status: ExamSessionStatus;
      student: { id: string; studentIdentifier: string; name: string };
      exam: { id: string; code: string; name: string };
      deviceIdentifier: string | null;
    }[];
  }> {
    const centre = await this.prisma.centre.findUnique({
      where: { id: centreId },
      select: {
        id: true,
        centreId: true,
        name: true,
        state: true,
        city: true,
        address: true,
        contactName: true,
        contactPhone: true,
        contactEmail: true,
        declaredCapacity: true,
        maxConcurrentDevices: true,
        status: true,
      },
    });
    if (!centre) throw new NotFoundException('Centre not found.');

    const [deviceRows, liveSessions] = await Promise.all([
      this.prisma.device.groupBy({ by: ['status'], where: { centreId }, _count: { _all: true } }),
      this.prisma.examSession.findMany({
        where: { centreId, status: ExamSessionStatus.IN_PROGRESS },
        select: {
          id: true,
          startedAt: true,
          expectedEndAt: true,
          status: true,
          student: { select: { id: true, studentIdentifier: true, name: true } },
          exam: { select: { id: true, code: true, name: true } },
          deviceSession: { select: { device: { select: { deviceIdentifier: true } } } },
        },
        orderBy: { startedAt: 'asc' },
      }),
    ]);

    const counts = Object.fromEntries(deviceRows.map((r) => [r.status, r._count._all])) as Partial<
      Record<DeviceStatus, number>
    >;
    const online = CONNECTED_DEVICE_STATUSES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
    const inExam = counts[DeviceStatus.IN_EXAMINATION] ?? 0;

    return {
      centre,
      devices: { online, inExam, available: Math.max(0, online - inExam) },
      liveSessions: liveSessions.map((s) => ({
        id: s.id,
        startedAt: s.startedAt,
        expectedEndAt: s.expectedEndAt,
        status: s.status,
        student: s.student,
        exam: s.exam,
        deviceIdentifier: s.deviceSession?.device.deviceIdentifier ?? null,
      })),
    };
  }

  async getLiveSessions(params: {
    examId?: string;
    centreId?: string;
    centreIds?: string[];
    status?: ExamSessionStatus;
    limit: number;
  }): Promise<{
    items: {
      id: string;
      status: ExamSessionStatus;
      startedAt: Date;
      expectedEndAt: Date;
      student: { id: string; studentIdentifier: string; name: string };
      exam: { id: string; code: string; name: string };
      centre: { id: string; centreId: string; name: string } | null;
      deviceIdentifier: string | null;
    }[];
  }> {
    const where: Prisma.ExamSessionWhereInput = {
      ...(params.examId ? { examId: params.examId } : {}),
      ...(params.centreId ? { centreId: params.centreId } : {}),
      ...(!params.centreId && params.centreIds ? { centreId: { in: params.centreIds } } : {}),
      ...(params.status ? { status: params.status } : { status: ExamSessionStatus.IN_PROGRESS }),
    };

    const sessions = await this.prisma.examSession.findMany({
      where,
      select: {
        id: true,
        status: true,
        startedAt: true,
        expectedEndAt: true,
        student: { select: { id: true, studentIdentifier: true, name: true } },
        exam: { select: { id: true, code: true, name: true } },
        centre: { select: { id: true, centreId: true, name: true } },
        deviceSession: { select: { device: { select: { deviceIdentifier: true } } } },
      },
      orderBy: { startedAt: 'desc' },
      take: params.limit,
    });

    return {
      items: sessions.map((s) => ({
        id: s.id,
        status: s.status,
        startedAt: s.startedAt,
        expectedEndAt: s.expectedEndAt,
        student: s.student,
        exam: s.exam,
        centre: s.centre,
        deviceIdentifier: s.deviceSession?.device.deviceIdentifier ?? null,
      })),
    };
  }

  private async deviceCountsForCentres(centreIds: string[]): Promise<{ devicesInUse: number; onlineDevices: number }> {
    const [inUse, online] = await Promise.all([
      this.prisma.device.count({ where: { centreId: { in: centreIds }, status: DeviceStatus.IN_EXAMINATION } }),
      this.prisma.device.count({ where: { centreId: { in: centreIds }, status: { in: CONNECTED_DEVICE_STATUSES } } }),
    ]);
    return { devicesInUse: inUse, onlineDevices: online };
  }
}
