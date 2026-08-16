import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  OperationalAlert,
  OperationalAlertSeverity,
  OperationalAlertType,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { NotificationProvider } from './providers/notification-provider.interface';
import { mockProviders, NotificationProviders, resolveNotificationProviders } from './providers/provider.registry';
import { NotificationListQueryDto } from './dto/notification-list-query.dto';

/** Maps the operational-alert feed (spec section 50) onto notification types (spec section 49). */
const NOTIFICATION_TYPE_BY_ALERT: Record<OperationalAlertType, NotificationType> = {
  CAPACITY_REACHED: NotificationType.CAPACITY_REACHED,
  LOW_AVAILABILITY: NotificationType.DEVICE_AVAILABILITY,
  MASS_DISCONNECTION: NotificationType.MASS_DISCONNECTION,
  UNEXPECTED_DEVICE_COUNT: NotificationType.DEVICE_COUNT,
  EXAMINATION_INCIDENT: NotificationType.INCIDENT,
};

const SEVERITY_RANK: Record<OperationalAlertSeverity, number> = {
  INFO: 0,
  WARNING: 1,
  CRITICAL: 2,
};

const TITLES: Record<NotificationType, string> = {
  CENTRE_ONLINE: 'Centre online',
  CENTRE_OFFLINE: 'Centre offline',
  CAPACITY_REACHED: 'Capacity reached',
  DEVICE_AVAILABILITY: 'Low device availability',
  DEVICE_COUNT: 'Unexpected device count',
  DEVICE_DISCONNECTED: 'Device disconnected',
  MASS_DISCONNECTION: 'Mass disconnection',
  EXAM_STARTED: 'Examination started',
  EXAM_ENDED: 'Examination ended',
  EXAM_PAUSED: 'Examination paused',
  STUDENT_STARTED: 'Student started',
  STUDENT_SUBMITTED: 'Student submitted',
  INCIDENT: 'Examination incident',
  SYSTEM: 'System notification',
};

/** Only alerts at or above this severity go out by email/SMS (configurable, default CRITICAL). */
const EMAIL_ALERT_SEVERITY = (process.env.NOTIFICATIONS_EMAIL_ALERT_SEVERITY ?? 'CRITICAL').toUpperCase() as OperationalAlertSeverity;

interface AdminRecipient {
  id: string;
  email: string | null;
  name: string;
}

interface DispatchParams {
  type: NotificationType;
  title: string;
  body: string;
  centreId?: string | null;
  metadata?: Prisma.InputJsonValue | null;
}

/**
 * Operational notifications (spec sections 49/88) riding on the existing
 * EventEmitter2 bus. MonitoringAlertsService consolidates raw device/exam
 * events into `monitoring.alert`; this service turns each alert into:
 *  1. one IN_APP Notification row per admin who cares (platform admins always,
 *     plus the centre's own admins when the alert is centre-scoped) — the row
 *     + the `notification.created` WebSocket event IS in-app delivery;
 *  2. EMAIL/SMS dispatch — only when a real provider is configured (default is
 *     mock/in-app only) and the alert clears the severity threshold.
 *
 * Notifications are a read model over real events, never the source of truth —
 * same rule as operational alerts (spec section 69).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly providers: NotificationProviders;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {
    this.providers = resolveNotificationProviders();
  }

  /** MonitoringAlertsService emits this for each new operational alert. */
  @OnEvent('monitoring.alert')
  async onOperationalAlert({ alert }: { alert: OperationalAlert }): Promise<void> {
    const type = NOTIFICATION_TYPE_BY_ALERT[alert.type] ?? NotificationType.SYSTEM;
    const recipients = await this.resolveAlertRecipients(alert.centreId);
    if (recipients.length === 0) return;

    await this.notifyAdmins({
      type,
      title: TITLES[type],
      body: alert.message,
      centreId: alert.centreId,
      metadata: alert.metadata as Prisma.InputJsonValue | null | undefined,
      recipients,
      severity: alert.severity,
    });
  }

  async listForUser(userId: string, query: NotificationListQueryDto): Promise<{
    items: Array<{
      id: string;
      type: NotificationType;
      title: string;
      body: string;
      metadata: Prisma.JsonValue | null;
      centreId: string | null;
      readAt: Date | null;
      createdAt: Date;
    }>;
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    unread: number;
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const where: Prisma.NotificationWhereInput = {
      recipientUserId: userId,
      channel: NotificationChannel.IN_APP,
      ...(query.unread === 'true' ? { readAt: null } : {}),
    };

    const [total, unread, items] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { recipientUserId: userId, channel: NotificationChannel.IN_APP, readAt: null } }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          metadata: true,
          recipientCentreId: true,
          readAt: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      items: items.map(({ recipientCentreId, ...rest }) => ({ ...rest, centreId: recipientCentreId })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      unread,
    };
  }

  async unreadCount(userId: string): Promise<{ unread: number }> {
    const unread = await this.prisma.notification.count({
      where: { recipientUserId: userId, channel: NotificationChannel.IN_APP, readAt: null },
    });
    return { unread };
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({ where: { id } });
    if (!notification || notification.recipientUserId !== userId) {
      throw new NotFoundException('Notification not found.');
    }
    if (notification.readAt) return notification;
    return this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  }

  /**
   * Self-test endpoint — exercises the provider plumbing with a real message.
   * Uses the configured provider, or the mock fallback when in-app-only.
   */
  async sendTest(userId: string): Promise<{ ok: boolean; email: string; sms: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
    const { email: emailProvider, sms: smsProvider } = mockProviders();
    const email = this.providers.email ?? emailProvider;
    const sms = this.providers.sms ?? smsProvider;

    const body =
      `This is a test notification from the MIVA CBT platform.\n` +
      `Generated for ${user?.name ?? 'an administrator'} at ${new Date().toISOString()}.`;

    await email.send({ to: user?.email ?? 'test@example.com', subject: 'MIVA CBT — test notification', body });
    await sms.send({ to: 'test@example.com', body });
    return { ok: true, email: email.name, sms: sms.name };
  }

  private async resolveAlertRecipients(centreId: string | null): Promise<AdminRecipient[]> {
    const platformAdmins = await this.prisma.user.findMany({
      where: { role: { in: [UserRole.SUPER_ADMIN, UserRole.PLATFORM_ADMIN] }, status: UserStatus.ACTIVE },
      select: { id: true, email: true, name: true },
    });

    const byId = new Map<string, AdminRecipient>(platformAdmins.map((u) => [u.id, u]));

    if (centreId) {
      const memberships = await this.prisma.centreUser.findMany({
        where: { centreId },
        include: { user: { select: { id: true, email: true, name: true, role: true, status: true } } },
      });
      for (const membership of memberships) {
        const { user } = membership;
        if (user.role === UserRole.CENTRE_ADMIN && user.status === UserStatus.ACTIVE) {
          byId.set(user.id, { id: user.id, email: user.email, name: user.name });
        }
      }
    }

    return [...byId.values()];
  }

  private async notifyAdmins(params: {
    type: NotificationType;
    title: string;
    body: string;
    centreId?: string | null;
    metadata?: Prisma.InputJsonValue | null;
    recipients: AdminRecipient[];
    severity: OperationalAlertSeverity;
  }): Promise<void> {
    const { type, title, body, centreId, metadata, recipients, severity } = params;

    const now = new Date();
    await this.prisma.notification.createMany({
      data: recipients.map((r) => ({
        type,
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
        title,
        body,
        metadata: metadata ?? undefined,
        recipientUserId: r.id,
        recipientCentreId: centreId ?? null,
        deliveredAt: now,
      })),
    });

    this.events.emit('notification.created', {
      notification: { type, title, body, centreId: centreId ?? null, createdAt: now },
      recipientUserIds: recipients.map((r) => r.id),
    });

    await this.dispatchChannels({ type, title, body, centreId, metadata, recipients, severity });
  }

  private async dispatchChannels(params: {
    type: NotificationType;
    title: string;
    body: string;
    centreId?: string | null;
    metadata?: Prisma.InputJsonValue | null;
    recipients: AdminRecipient[];
    severity: OperationalAlertSeverity;
  }): Promise<void> {
    const { type, title, body, centreId, metadata, recipients, severity } = params;
    if (SEVERITY_RANK[severity] < SEVERITY_RANK[EMAIL_ALERT_SEVERITY]) return;

    const { email: emailProvider, sms: smsProvider } = this.providers;

    if (emailProvider) {
      for (const recipient of recipients) {
        if (!recipient.email) continue;
        await this.dispatchOne({
          channel: NotificationChannel.EMAIL,
          provider: emailProvider,
          type,
          title,
          body,
          to: recipient.email,
          recipientUserId: recipient.id,
          centreId,
          metadata,
        });
      }
    }

    if (smsProvider && centreId) {
      const centre = await this.prisma.centre.findUnique({
        where: { id: centreId },
        select: { contactPhone: true },
      });
      if (centre?.contactPhone) {
        await this.dispatchOne({
          channel: NotificationChannel.SMS,
          provider: smsProvider,
          type,
          title,
          body,
          to: centre.contactPhone,
          recipientCentreId: centreId,
          metadata,
        });
      }
    }
  }

  private async dispatchOne(params: {
    channel: NotificationChannel;
    provider: NotificationProvider;
    type: NotificationType;
    title: string;
    body: string;
    to: string;
    recipientUserId?: string;
    recipientCentreId?: string;
    centreId?: string | null;
    metadata?: Prisma.InputJsonValue | null;
  }): Promise<void> {
    const row = await this.prisma.notification.create({
      data: {
        type: params.type,
        channel: params.channel,
        status: NotificationStatus.PENDING,
        title: params.title,
        body: params.body,
        metadata: params.metadata ?? undefined,
        recipientUserId: params.recipientUserId,
        recipientCentreId: params.recipientCentreId,
      },
    });

    try {
      await params.provider.send({ to: params.to, subject: params.title, body: params.body });
      await this.prisma.notification.update({
        where: { id: row.id },
        data: { status: NotificationStatus.SENT, deliveredAt: new Date(), provider: params.provider.name },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`[notification:${params.channel}] ${params.type} failed to send: ${message}`);
      await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage: message,
          provider: params.provider.name,
        },
      });
    }
  }
}
