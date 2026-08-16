import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CentreStatus,
  DeviceStatus,
  OperationalAlert,
  OperationalAlertSeverity,
  OperationalAlertType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

const MASS_DISCONNECT_THRESHOLD = Number(process.env.MONITORING_MASS_DISCONNECT_THRESHOLD ?? 5);
const LOW_AVAILABILITY_THRESHOLD = Number(process.env.MONITORING_LOW_AVAILABILITY_THRESHOLD ?? 1);
/** An unacknowledged alert of the same scope suppresses re-firing for this long (spec section 50 "configurable"). */
const ALERT_COOLDOWN_MS = Number(process.env.MONITORING_ALERT_COOLDOWN_MS ?? 600_000);

const AVAILABLE_DEVICE_STATUSES: DeviceStatus[] = [DeviceStatus.ONLINE, DeviceStatus.IDLE, DeviceStatus.CONNECTING];

/**
 * Operational alerting (spec section 50) driven entirely by the existing
 * EventEmitter2 bus — DevicesService and ExamSessionsService emit plain
 * "something happened" events, this service decides whether that event is
 * alert-worthy and records it. No module imports between them, so there is no
 * dependency cycle risk. Alerts are a read model for the monitoring dashboard,
 * never the source of truth (the underlying Device/ExamSession rows are).
 *
 * Deliberately debounced per (type, centre, exam) scope — this is a live
 * incident feed, not a log of every firing.
 */
@Injectable()
export class MonitoringAlertsService {
  private readonly logger = new Logger(MonitoringAlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  async record(params: {
    type: OperationalAlertType;
    severity: OperationalAlertSeverity;
    centreId?: string;
    examId?: string;
    message: string;
    metadata?: Record<string, unknown>;
  }): Promise<OperationalAlert | null> {
    const { type, severity, centreId, examId, message, metadata } = params;

    const recent = await this.prisma.operationalAlert.findFirst({
      where: {
        type,
        centreId: centreId ?? null,
        examId: examId ?? null,
        acknowledgedAt: null,
        createdAt: { gt: new Date(Date.now() - ALERT_COOLDOWN_MS) },
      },
      select: { id: true },
    });
    if (recent) return null;

    const alert = await this.prisma.operationalAlert.create({
      data: {
        type,
        severity,
        centreId,
        examId,
        message,
        metadata: metadata as Prisma.InputJsonValue | undefined,
      },
    });
    this.logger.warn(`[alert:${type}] ${message}`);
    this.emit(alert);
    return alert;
  }

  async acknowledge(id: string, actorId: string): Promise<OperationalAlert> {
    const existing = await this.prisma.operationalAlert.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Alert not found.');
    return this.prisma.operationalAlert.update({
      where: { id },
      data: { acknowledgedAt: new Date(), acknowledgedBy: actorId },
    });
  }

  async list(params: {
    centreId?: string;
    centreIds?: string[];
    examId?: string;
    type?: OperationalAlertType;
    page: number;
    pageSize: number;
  }): Promise<{
    items: OperationalAlert[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const where: Prisma.OperationalAlertWhereInput = {
      ...(params.centreId ? { centreId: params.centreId } : {}),
      ...(!params.centreId && params.centreIds ? { centreId: { in: params.centreIds } } : {}),
      ...(params.examId ? { examId: params.examId } : {}),
      ...(params.type ? { type: params.type } : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.operationalAlert.count({ where }),
      this.prisma.operationalAlert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.pageSize,
        take: params.pageSize,
        include: {
          centre: { select: { id: true, centreId: true, name: true } },
          exam: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);

    return { items, total, page: params.page, pageSize: params.pageSize, totalPages: Math.max(1, Math.ceil(total / params.pageSize)) };
  }

  /** DevicesService emits this after every device state change — cheapest place to watch availability/count drift. */
  @OnEvent('device.summary-changed')
  async onDeviceSummaryChanged({ centreId }: { centreId: string }): Promise<void> {
    const centre = await this.prisma.centre.findUnique({
      where: { id: centreId },
      select: {
        name: true,
        status: true,
        declaredCapacity: true,
        _count: { select: { devices: true } },
      },
    });
    if (!centre || centre.status !== CentreStatus.ACTIVE) return;
    if (centre._count.devices === 0) return;

    const available = await this.prisma.device.count({
      where: { centreId, status: { in: AVAILABLE_DEVICE_STATUSES } },
    });
    if (available < LOW_AVAILABILITY_THRESHOLD) {
      await this.record({
        type: OperationalAlertType.LOW_AVAILABILITY,
        severity: OperationalAlertSeverity.WARNING,
        centreId,
        message: `Only ${available} device(s) available at ${centre.name} (threshold ${LOW_AVAILABILITY_THRESHOLD}).`,
        metadata: { available },
      });
    }

    if (centre._count.devices > centre.declaredCapacity) {
      await this.record({
        type: OperationalAlertType.UNEXPECTED_DEVICE_COUNT,
        severity: OperationalAlertSeverity.WARNING,
        centreId,
        message: `${centre.name} has ${centre._count.devices} registered device(s) against a declared capacity of ${centre.declaredCapacity}.`,
        metadata: { registered: centre._count.devices, declaredCapacity: centre.declaredCapacity },
      });
    }
  }

  /** DevicesService.reconcileStaleDevices emits this per centre when it sweeps a batch offline. */
  @OnEvent('monitoring.mass-disconnected')
  async onMassDisconnected({ centreId, count }: { centreId: string; count: number }): Promise<void> {
    if (count < MASS_DISCONNECT_THRESHOLD) return;
    const centre = await this.prisma.centre.findUnique({ where: { id: centreId }, select: { name: true } });
    await this.record({
      type: OperationalAlertType.MASS_DISCONNECTION,
      severity: OperationalAlertSeverity.CRITICAL,
      centreId,
      message: `${count} device(s) at ${centre?.name ?? 'a centre'} disconnected at once — possible network/centre-wide event.`,
      metadata: { count },
    });
  }

  /** ExamSessionsService.start emits this the moment a centre hits its per-exam capacity. */
  @OnEvent('monitoring.capacity-reached')
  async onCapacityReached({
    centreId,
    examId,
    capacity,
    active,
  }: {
    centreId: string;
    examId: string;
    capacity: number;
    active: number;
  }): Promise<void> {
    const [centre, exam] = await Promise.all([
      this.prisma.centre.findUnique({ where: { id: centreId }, select: { name: true } }),
      this.prisma.exam.findUnique({ where: { id: examId }, select: { name: true, code: true } }),
    ]);
    await this.record({
      type: OperationalAlertType.CAPACITY_REACHED,
      severity: OperationalAlertSeverity.WARNING,
      centreId,
      examId,
      message: `${exam?.name ?? examId} has reached capacity (${capacity} active session(s)) at ${centre?.name ?? 'a centre'}.`,
      metadata: { capacity, active },
    });
  }

  private emit(alert: OperationalAlert): void {
    // RealtimeGateway listens and routes to `admin:monitoring` + `centre:{id}`.
    this.events.emit('monitoring.alert', { alert });
  }
}
