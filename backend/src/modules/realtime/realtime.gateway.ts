import { Logger, UnauthorizedException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { UserRole } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { AccessTokenPayload, AuthPrincipalResolver } from '@/modules/auth/auth-principal.resolver';
import { DevicesService } from '@/modules/devices/devices.service';

interface DeviceSocketData {
  principalType: 'centre';
  deviceId: string;
  deviceSessionId: string;
  centreDbId: string;
}
interface UserSocketData {
  principalType: 'user';
  /** The admin user id this socket belongs to — used to route per-recipient notifications. */
  userId: string;
}
type SocketData = DeviceSocketData | UserSocketData;

const allowedOrigins = [process.env.MANAGEMENT_PORTAL_URL, process.env.STUDENT_PORTAL_URL].filter(
  (v): v is string => Boolean(v),
);

/**
 * Single gateway serving two very different kinds of client (spec section
 * 71 / Phase 3):
 *  - a CBT device (principalType 'centre' + a client-generated
 *    deviceIdentifier) — the live socket connection itself IS the device's
 *    presence signal; connect/heartbeat/disconnect drive Device/DeviceSession
 *    state via DevicesService.
 *  - an admin observer (principalType 'user') — joins read-only rooms to
 *    receive live device-count updates, never creates a Device row.
 *
 * Room layout: `centre:{centreId}` (device + centre-scoped admins),
 * `admin:monitoring` (platform-wide, SUPER_ADMIN/PLATFORM_ADMIN only).
 */
@WebSocketGateway({ cors: { origin: allowedOrigins, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly principalResolver: AuthPrincipalResolver,
    private readonly devicesService: DevicesService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      if (!token) throw new UnauthorizedException('Missing access token.');

      const payload = this.jwtService.verify<AccessTokenPayload>(token, {
        secret: process.env.JWT_SECRET,
        algorithms: ['HS256'],
      });
      const principal = await this.principalResolver.resolve(payload);

      // A student token here is always a BUG, never a legitimate observer:
      // this gateway's only device-presence client (the Student Portal kiosk)
      // must authenticate with the CENTRE principal. Before this rejection,
      // a socket that arrived with a candidate's token (e.g. after a mid-exam
      // reconnect grabbed the wrong slot from the client's token store) fell
      // through to the user branch below and "connected" as a silent
      // no-op observer — the laptop vanished from live monitoring (Online /
      // In Exam = 0) while its candidate kept writing, with nothing on
      // either end surfacing why. Fail loudly instead.
      if (principal.principalType === 'student') {
        throw new UnauthorizedException('Device connections require a CBT centre session — please sign the centre in again.');
      }

      if (principal.principalType === 'centre') {
        const deviceIdentifier = client.handshake.auth?.deviceIdentifier as string | undefined;
        if (!deviceIdentifier) throw new UnauthorizedException('deviceIdentifier is required for a device connection.');

        const rawMetadata = client.handshake.auth?.metadata;
        const metadata =
          rawMetadata && typeof rawMetadata === 'object' ? (rawMetadata as Record<string, unknown>) : undefined;

        const { device, deviceSession } = await this.devicesService.connect({
          centreId: principal.centreDbId!,
          deviceIdentifier,
          metadata,
          ipAddress: client.handshake.address,
          userAgent: client.handshake.headers['user-agent'],
        });

        if (!client.connected) {
          // The socket dropped while connect() was still awaiting the DB
          // (tab closed, flaky network) — handleDisconnect already ran with
          // client.data unset, so it was a no-op and never called
          // disconnect() for the row we just created. Without this, that
          // row sits ONLINE (counting against the centre's capacity) until
          // the next 15s stale sweep, 45s after its last heartbeat.
          await this.devicesService.disconnect(device.id, deviceSession.id).catch((err) => {
            this.logger.error(
              `Failed to clean up device after a connect-time disconnect race: ${err instanceof Error ? err.message : err}`,
            );
          });
          return;
        }

        const data: DeviceSocketData = {
          principalType: 'centre',
          deviceId: device.id,
          deviceSessionId: deviceSession.id,
          centreDbId: principal.centreDbId!,
        };
        client.data = data;
        await client.join(`centre:${principal.centreDbId}`);
        this.logger.log(`Device connected: ${deviceIdentifier} @ centre ${principal.centreCode}`);
        return;
      }

      const data: UserSocketData = { principalType: 'user', userId: principal.sub };
      client.data = data;
      if (principal.role === UserRole.SUPER_ADMIN || principal.role === UserRole.PLATFORM_ADMIN) {
        await client.join('admin:monitoring');
      }
      for (const centreId of principal.scopedCentreIds ?? []) {
        await client.join(`centre:${centreId}`);
      }
    } catch (err) {
      // Surface the real reason (e.g. "at concurrent device limit") rather
      // than a blanket "Unauthorized" — NestJS HttpException messages here
      // are already user-safe (ForbiddenException/UnauthorizedException),
      // never raw internals.
      const message = err instanceof Error ? err.message : 'Unauthorized';
      this.logger.warn(`Rejected socket connection: ${message}`);
      client.emit('error', { message });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const data = client.data as SocketData | undefined;
    if (data?.principalType !== 'centre') return;

    await this.devicesService.disconnect(data.deviceId, data.deviceSessionId).catch((err) => {
      this.logger.error(`Failed to mark device offline on disconnect: ${err instanceof Error ? err.message : err}`);
    });
  }

  @SubscribeMessage('device:heartbeat')
  async onHeartbeat(@ConnectedSocket() client: Socket): Promise<void> {
    const data = client.data as SocketData | undefined;
    if (data?.principalType !== 'centre') return;
    await this.devicesService.heartbeat(data.deviceId, data.deviceSessionId);
  }

  /**
   * DeviceSession ids of every CBT device socket genuinely still connected
   * to this instance right now. Used by RealtimeReconciliationService to
   * avoid flip-flopping a device to OFFLINE purely because its app-level
   * `device:heartbeat` timer got throttled by the browser (e.g. a
   * backgrounded/minimized kiosk tab) — Socket.IO's own transport-level
   * ping/pong is driven by incoming network activity, not a JS
   * `setInterval`, so it survives that throttling far more reliably than
   * our own heartbeat timer does. If the socket is actually still open,
   * trust that over a stale `lastHeartbeatAt` column.
   */
  async getConnectedDeviceSessionIds(): Promise<Set<string>> {
    if (!this.server) return new Set();
    const ids = new Set<string>();
    for (const socket of await this.server.fetchSockets()) {
      const data = socket.data as SocketData | undefined;
      if (data?.principalType === 'centre') ids.add(data.deviceSessionId);
    }
    return ids;
  }

  /** DevicesService emits this after any state change — fan out the updated summary to the affected rooms. */
  @OnEvent('device.summary-changed')
  async onDeviceSummaryChanged({ centreId }: { centreId: string }): Promise<void> {
    if (!this.server) return;
    const summary = await this.devicesService.summary({ centreId });
    this.server.to(`centre:${centreId}`).to('admin:monitoring').emit('centre:device-summary', { centreId, ...summary });
  }

  /** DevicesService emits this on an admin-initiated block — force-drop the live socket, if any. */
  @OnEvent('device.blocked')
  async onDeviceBlocked({ deviceId }: { deviceId: string }): Promise<void> {
    if (!this.server) return;
    for (const socket of await this.server.fetchSockets()) {
      const data = socket.data as SocketData | undefined;
      if (data?.principalType === 'centre' && data.deviceId === deviceId) {
        socket.emit('device:blocked', { deviceId });
        socket.disconnect(true);
      }
    }
  }

  /** MonitoringAlertsService emits this for each new operational alert — fan out to the rooms that care (spec section 50/62). */
  @OnEvent('monitoring.alert')
  onMonitoringAlert({ alert }: { alert: { id: string; centreId: string | null } }): void {
    if (!this.server) return;
    if (alert.centreId) this.server.to(`centre:${alert.centreId}`).emit('monitoring:alert', { alert });
    this.server.to('admin:monitoring').emit('monitoring:alert', { alert });
  }

  /**
   * NotificationsService emits this after writing per-recipient IN_APP rows —
   * route the event only to the sockets of the admins the rows were written
   * for (spec section 88: event → WebSocket → Admin Dashboard). The list is
   * per-recipient, so this cannot go through the broadcast rooms.
   */
  @OnEvent('notification.created')
  async onNotificationCreated({
    notification,
    recipientUserIds,
  }: {
    notification: { type: string; title: string; body: string; centreId: string | null; createdAt: Date };
    recipientUserIds: string[];
  }): Promise<void> {
    if (!this.server) return;
    const wanted = new Set(recipientUserIds);
    for (const socket of await this.server.fetchSockets()) {
      const data = socket.data as SocketData | undefined;
      if (data?.principalType === 'user' && wanted.has(data.userId)) {
        socket.emit('notification:created', { notification });
      }
    }
  }
}
