import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CentreStatus, Device, DeviceSession, DeviceSessionStatus, DeviceStatus, ExamSessionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

/** No heartbeat/reconnect in this window is treated as a dropped connection (see reconcileStaleDevices). */
const HEARTBEAT_STALE_MS = 45_000;

const ACTIVE_DEVICE_STATUSES: DeviceStatus[] = [
  DeviceStatus.CONNECTING,
  DeviceStatus.ONLINE,
  DeviceStatus.IDLE,
  DeviceStatus.IN_EXAMINATION,
];
const ACTIVE_SESSION_STATUSES: DeviceSessionStatus[] = [
  DeviceSessionStatus.CONNECTING,
  DeviceSessionStatus.ONLINE,
  DeviceSessionStatus.IDLE,
  DeviceSessionStatus.IN_EXAMINATION,
];

export interface ConnectDeviceParams {
  /** Centre.id (DB id) — resolved from the centre JWT, never client-supplied. */
  centreId: string;
  deviceIdentifier: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export interface DeviceSummary {
  /** All devices matching the filter, across every status (i.e. every device ever registered, not just currently online). */
  total: number;
  byStatus: Record<DeviceStatus, number>;
  /** Only set when a single centreId was requested — a platform-wide summary has no single capacity. */
  capacity: number | null;
}

const EMPTY_STATUS_COUNTS: Record<DeviceStatus, number> = {
  CONNECTING: 0,
  ONLINE: 0,
  IN_EXAMINATION: 0,
  IDLE: 0,
  OFFLINE: 0,
  BLOCKED: 0,
};

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * Registers a device connection, enforcing the centre's
   * maxConcurrentDevices cap with a real row lock (spec section 71) — unlike
   * Centre ID generation (admin-driven, low concurrency), concurrent connect
   * attempts right at capacity are the normal case here and must be
   * serialized correctly rather than just "good enough".
   */
  async connect(params: ConnectDeviceParams): Promise<{ device: Device; deviceSession: DeviceSession }> {
    const { centreId, deviceIdentifier, metadata, ipAddress, userAgent } = params;

    const result = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Row-lock the centre for the duration of the capacity check + write
      // so two devices connecting at the same instant can't both slip in
      // over the limit.
      await tx.$queryRaw`SELECT id FROM centres WHERE id = ${centreId} FOR UPDATE`;

      const centre = await tx.centre.findUnique({ where: { id: centreId } });
      if (!centre || centre.status !== CentreStatus.ACTIVE) {
        throw new ForbiddenException('This centre is not active.');
      }

      const existingDevice = await tx.device.findUnique({ where: { deviceIdentifier } });
      if (existingDevice?.status === DeviceStatus.BLOCKED) {
        // Without this check, block() only kills the device's CURRENT
        // socket (via the 'device.blocked' event) — nothing stopped it
        // reconnecting immediately afterward and this upsert flipping it
        // straight back to ONLINE.
        throw new ForbiddenException('This device has been blocked by a platform administrator.');
      }
      if (existingDevice && existingDevice.centreId !== centreId) {
        // deviceIdentifier is globally unique but entirely client-supplied
        // (see connect callers) — without this, a device already active at
        // Centre A could be silently "moved" to Centre B just by another
        // caller supplying the same identifier in a Centre B session,
        // desyncing Centre A's device list/capacity from reality.
        throw new ForbiddenException('This device is already registered at a different centre.');
      }

      // Excludes this same deviceIdentifier's own prior row so a quick
      // reconnect (e.g. a page refresh) doesn't count against itself before
      // the old session is reconciled offline.
      const activeCount = await tx.device.count({
        where: {
          centreId,
          status: { in: ACTIVE_DEVICE_STATUSES },
          deviceIdentifier: { not: deviceIdentifier },
        },
      });
      if (activeCount >= centre.maxConcurrentDevices) {
        throw new ForbiddenException(`This centre has reached its concurrent device limit (${centre.maxConcurrentDevices}).`);
      }

      // Resume detection (spec section 71 "reload mid-exam resumes"): if any
      // recent session of this device is bound to a live exam session, that
      // exact DeviceSession row must SURVIVE this reconnect —
      // ExamSession.deviceSessionId points at it, and flipping the seat to a
      // fresh ONLINE row would orphan the binding and drop the laptop out of
      // monitoring's "In Exam" count for the rest of the paper. Crucially
      // this scans RECENT ROWS OF ANY STATUS, not just active ones: a socket
      // blip fires disconnect() first, which closes the row mid-exam, so the
      // evidence is gone by the time the automatic reconnect arrives. Reuse
      // the bound row (reviving it if needed); close out only other strays.
      const recentSessions = existingDevice
        ? await tx.deviceSession.findMany({
            where: { deviceId: existingDevice.id },
            orderBy: { connectedAt: 'desc' },
            take: 25,
            select: { id: true },
          })
        : [];
      const resumableSessionId =
        recentSessions.length > 0
          ? (
              await tx.examSession.findFirst({
                where: {
                  deviceSessionId: { in: recentSessions.map((s) => s.id) },
                  status: ExamSessionStatus.IN_PROGRESS,
                  expectedEndAt: { gt: new Date() },
                },
                select: { deviceSessionId: true },
              })
            )?.deviceSessionId ?? null
          : null;

      const device = await tx.device.upsert({
        where: { deviceIdentifier },
        create: {
          deviceIdentifier,
          centreId,
          status: DeviceStatus.ONLINE,
          ...(metadata !== undefined ? { metadata: metadata as Prisma.InputJsonValue } : {}),
        },
        update: {
          centreId,
          status: resumableSessionId ? DeviceStatus.IN_EXAMINATION : DeviceStatus.ONLINE,
          lastSeenAt: new Date(),
          ...(metadata !== undefined ? { metadata: metadata as Prisma.InputJsonValue } : {}),
        },
      });

      // Close out any session(s) left dangling from a prior connection that
      // never got a clean disconnect (network drop, tab closed) — without
      // this, the device could end up with two "active" DeviceSession rows,
      // and reconcileStaleDevices() would later flip THIS BRAND-NEW session
      // back to OFFLINE the moment the old, abandoned one goes stale.
      // (The resumable row — if any — is deliberately spared above.)
      await tx.deviceSession.updateMany({
        where: {
          deviceId: device.id,
          status: { in: ACTIVE_SESSION_STATUSES },
          ...(resumableSessionId ? { id: { not: resumableSessionId } } : {}),
        },
        data: { status: DeviceSessionStatus.OFFLINE, disconnectedAt: new Date() },
      });

      const deviceSession = resumableSessionId
        ? await tx.deviceSession.update({
            where: { id: resumableSessionId },
            // Revive: the bound row may be OFFLINE (disconnect() ran during
            // the blip) or stale — either way the seat is live again now.
            data: {
              status: DeviceSessionStatus.IN_EXAMINATION,
              lastHeartbeatAt: new Date(),
              disconnectedAt: null,
              ipAddress,
              userAgent,
            },
          })
        : await tx.deviceSession.create({
            data: { deviceId: device.id, centreId, status: DeviceSessionStatus.ONLINE, ipAddress, userAgent },
          });

      return { device, deviceSession };
    });

    this.events.emit('device.summary-changed', { centreId });
    return result;
  }

  async heartbeat(deviceId: string, deviceSessionId: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.device.update({ where: { id: deviceId }, data: { lastSeenAt: now } }),
      this.prisma.deviceSession.update({ where: { id: deviceSessionId }, data: { lastHeartbeatAt: now } }),
    ]);
  }

  async disconnect(deviceId: string, deviceSessionId: string): Promise<void> {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId }, select: { centreId: true } });

    // updateMany + a `status: { not: BLOCKED }` guard, not a plain update —
    // the socket disconnect that fires immediately after block() forcibly
    // kicks a device (see RealtimeGateway.onDeviceBlocked) must NOT
    // overwrite the BLOCKED status block() just wrote with OFFLINE.
    await this.prisma.$transaction([
      this.prisma.device.updateMany({
        where: { id: deviceId, status: { not: DeviceStatus.BLOCKED } },
        data: { status: DeviceStatus.OFFLINE },
      }),
      this.prisma.deviceSession.updateMany({
        where: { id: deviceSessionId, status: { not: DeviceSessionStatus.BLOCKED } },
        data: { status: DeviceSessionStatus.OFFLINE, disconnectedAt: new Date() },
      }),
    ]);

    if (device) this.events.emit('device.summary-changed', { centreId: device.centreId });
  }

  /**
   * Marks devices OFFLINE when their session has gone quiet for longer than
   * HEARTBEAT_STALE_MS (covers a dropped connection the socket layer never
   * saw a clean disconnect for — network drop, device power loss, etc.).
   * Runs on an in-process interval (see RealtimeReconciliationService) —
   * fine for a single backend instance; swap for a BullMQ repeatable job
   * behind this same method if running more than one.
   *
   * `liveSessionIds` (from RealtimeGateway.getConnectedDeviceSessionIds) are
   * DeviceSessions whose socket is still genuinely connected right now, even
   * though their `lastHeartbeatAt` looks stale — typically a backgrounded or
   * minimized kiosk browser tab, where Chrome/Firefox throttle JS
   * `setInterval` timers (so the client's periodic `device:heartbeat` stops
   * firing reliably) while the underlying Socket.IO connection, whose
   * transport-level ping/pong is driven by incoming network activity rather
   * than a throttled app timer, stays open. Without this distinction, an
   * admin watching a genuinely-still-connected device would see it flip to
   * "offline" every time its tab goes idle, self-correcting only once
   * something (a page reload, a fresh heartbeat) touches `lastHeartbeatAt`
   * again — a false signal, not a real disconnect. These sessions are
   * refreshed (treated as an implicit heartbeat) instead of flipped, so only
   * sessions with NO live socket at all — the connection actually dropped,
   * or this instance restarted and lost its in-memory socket registry — are
   * marked OFFLINE.
   */
  async reconcileStaleDevices(liveSessionIds: Set<string> = new Set()): Promise<void> {
    const staleBefore = new Date(Date.now() - HEARTBEAT_STALE_MS);
    const staleCandidates = await this.prisma.deviceSession.findMany({
      where: { status: { in: ACTIVE_SESSION_STATUSES }, lastHeartbeatAt: { lt: staleBefore } },
      select: { id: true, deviceId: true, centreId: true },
    });
    if (!staleCandidates.length) return;

    type StaleSession = { id: string; deviceId: string; centreId: string };
    const stillLive = staleCandidates.filter((s: StaleSession) => liveSessionIds.has(s.id));
    const trulyStale = staleCandidates.filter((s: StaleSession) => !liveSessionIds.has(s.id));

    if (stillLive.length) {
      const now = new Date();
      const liveDeviceIds = [...new Set(stillLive.map((s: StaleSession) => s.deviceId))];
      await this.prisma.$transaction([
        this.prisma.deviceSession.updateMany({ where: { id: { in: stillLive.map((s: StaleSession) => s.id) } }, data: { lastHeartbeatAt: now } }),
        this.prisma.device.updateMany({ where: { id: { in: liveDeviceIds } }, data: { lastSeenAt: now } }),
      ]);
      this.logger.debug(`Refreshed ${stillLive.length} heartbeat-stale-but-still-connected device session(s) instead of flipping them offline.`);
    }

    if (!trulyStale.length) return;

    const sessionIds = trulyStale.map((s: StaleSession) => s.id);
    const deviceIds = [...new Set(trulyStale.map((s: StaleSession) => s.deviceId))];
    const centreIds = [...new Set(trulyStale.map((s: StaleSession) => s.centreId))];

    await this.prisma.$transaction([
      this.prisma.deviceSession.updateMany({
        where: { id: { in: sessionIds } },
        data: { status: DeviceSessionStatus.OFFLINE, disconnectedAt: new Date() },
      }),
      this.prisma.device.updateMany({ where: { id: { in: deviceIds } }, data: { status: DeviceStatus.OFFLINE } }),
    ]);

    this.logger.log(`Reconciled ${trulyStale.length} stale device session(s) across ${centreIds.length} centre(s).`);
    for (const centreId of centreIds) this.events.emit('device.summary-changed', { centreId });

    // MonitoringAlertsService decides whether a per-centre count is worth an
    // alert (its own MASS_DISCONNECTION threshold) — emit the raw counts here.
    const byCentre = new Map<string, number>();
    for (const s of trulyStale) byCentre.set(s.centreId, (byCentre.get(s.centreId) ?? 0) + 1);
    for (const [centreId, count] of byCentre) {
      this.events.emit('monitoring.mass-disconnected', { centreId, count });
    }
  }

  async list(params: { page: number; pageSize: number; centreId?: string; centreIds?: string[]; status?: DeviceStatus }) {
    const { page, pageSize, centreId, centreIds, status } = params;
    const where: Prisma.DeviceWhereInput = {
      ...(centreId ? { centreId } : {}),
      ...(!centreId && centreIds ? { centreId: { in: centreIds } } : {}),
      ...(status ? { status } : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.device.count({ where }),
      this.prisma.device.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { centre: { select: { id: true, centreId: true, name: true } } },
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async summary(params: { centreId?: string; centreIds?: string[] } = {}): Promise<DeviceSummary> {
    const { centreId, centreIds } = params;
    const where: Prisma.DeviceWhereInput = {
      ...(centreId ? { centreId } : {}),
      ...(!centreId && centreIds ? { centreId: { in: centreIds } } : {}),
    };

    const grouped = await this.prisma.device.groupBy({ by: ['status'], where, _count: { _all: true } });
    const byStatus = { ...EMPTY_STATUS_COUNTS };
    let total = 0;
    for (const row of grouped) {
      byStatus[row.status] = row._count._all;
      total += row._count._all;
    }

    let capacity: number | null = null;
    if (centreId) {
      const centre = await this.prisma.centre.findUnique({ where: { id: centreId }, select: { maxConcurrentDevices: true } });
      capacity = centre?.maxConcurrentDevices ?? null;
    }

    return { total, byStatus, capacity };
  }

  /**
   * Frees a device that was bound to an exam session that has just reached a
   * terminal state (submitted or time-expired). Only rows still marked
   * IN_EXAMINATION are flipped back to ONLINE, so a device that was already
   * blocked, disconnected, or released by an earlier idempotent path is left
   * untouched — this never resurrects a stale session or clears a block.
   */
  async releaseFromExamination(deviceSessionId: string | null): Promise<void> {
    if (!deviceSessionId) return;

    const deviceSession = await this.prisma.deviceSession.findUnique({
      where: { id: deviceSessionId },
      select: { deviceId: true, centreId: true },
    });
    if (!deviceSession) return;

    await this.prisma.$transaction([
      this.prisma.deviceSession.updateMany({
        where: { id: deviceSessionId, status: DeviceSessionStatus.IN_EXAMINATION },
        data: { status: DeviceSessionStatus.ONLINE },
      }),
      this.prisma.device.updateMany({
        where: { id: deviceSession.deviceId, status: DeviceStatus.IN_EXAMINATION },
        data: { status: DeviceStatus.ONLINE },
      }),
    ]);

    this.events.emit('device.summary-changed', { centreId: deviceSession.centreId });
  }

  /** Forcibly blocks a misbehaving device — it can't reconnect until unblocked (spec section 8-ish "kick a device"). */
  async block(id: string): Promise<Device> {
    const device = await this.prisma.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Device not found.');

    const updated = await this.prisma.device.update({ where: { id }, data: { status: DeviceStatus.BLOCKED } });
    await this.prisma.deviceSession.updateMany({
      where: { deviceId: id, status: { in: ACTIVE_SESSION_STATUSES } },
      data: { status: DeviceSessionStatus.BLOCKED, disconnectedAt: new Date() },
    });

    this.events.emit('device.summary-changed', { centreId: device.centreId });
    // RealtimeGateway listens for this to forcibly disconnect the live socket, if any.
    this.events.emit('device.blocked', { deviceId: id });
    return updated;
  }

  async unblock(id: string): Promise<Device> {
    const device = await this.prisma.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Device not found.');

    // Does NOT set it back ONLINE — the device must re-establish its own
    // connection, which re-runs the capacity check honestly.
    const updated = await this.prisma.device.update({ where: { id }, data: { status: DeviceStatus.OFFLINE } });
    this.events.emit('device.summary-changed', { centreId: device.centreId });
    return updated;
  }
}
