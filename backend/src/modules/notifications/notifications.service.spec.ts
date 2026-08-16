import { NotificationChannel, NotificationStatus, NotificationType, OperationalAlertType, UserRole } from '@prisma/client';
import { NotificationsService } from './notifications.service';

const prismaMock: any = {
  user: { findMany: jest.fn(), findUnique: jest.fn() },
  centreUser: { findMany: jest.fn() },
  centre: { findUnique: jest.fn() },
  notification: {
    createMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  $transaction: jest.fn((arg: unknown) => (typeof arg === 'function' ? arg(prismaMock) : Promise.all(arg as unknown[]))),
};

const eventsMock = { emit: jest.fn() };

describe('NotificationsService', () => {
  let service: NotificationsService;

  const originalEmailProvider = process.env.EMAIL_PROVIDER;
  const originalSmsProvider = process.env.SMS_PROVIDER;

  beforeAll(() => {
    // The @prisma/client import chain loads backend/.env, so a local dev .env
    // with EMAIL_PROVIDER=smtp would otherwise leak a real SMTP transporter
    // into these unit tests. Pin to mock so only the explicit per-test
    // provider stubs exercise real dispatch.
    process.env.EMAIL_PROVIDER = 'mock';
    process.env.SMS_PROVIDER = 'mock';
  });

  afterAll(() => {
    if (originalEmailProvider === undefined) delete process.env.EMAIL_PROVIDER;
    else process.env.EMAIL_PROVIDER = originalEmailProvider;
    if (originalSmsProvider === undefined) delete process.env.SMS_PROVIDER;
    else process.env.SMS_PROVIDER = originalSmsProvider;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationsService(prismaMock as any, eventsMock as any);
  });

  const platformAdmin = { id: 'user-platform', email: 'platform@miva.university', name: 'Platform Admin' };
  const centreAdmin = { id: 'user-centre', email: 'centre@miva.university', name: 'Centre Admin' };
  const centreId = 'centre-1';

  describe('onOperationalAlert', () => {
    it('creates IN_APP rows for platform admins and emits the WS event for a platform-wide alert', async () => {
      prismaMock.user.findMany.mockResolvedValue([platformAdmin]);
      prismaMock.notification.createMany.mockResolvedValue({ count: 1 });

      await service.onOperationalAlert({
        alert: {
          id: 'alert-1',
          type: OperationalAlertType.MASS_DISCONNECTION,
          severity: 'CRITICAL',
          centreId: null,
          examId: null,
          message: '5 devices disconnected at once',
          metadata: null,
          createdAt: new Date(),
        } as any,
      });

      expect(prismaMock.notification.createMany).toHaveBeenCalledTimes(1);
      const data = prismaMock.notification.createMany.mock.calls[0][0].data;
      expect(data).toHaveLength(1);
      expect(data[0]).toMatchObject({
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
        recipientUserId: 'user-platform',
        recipientCentreId: null,
        type: NotificationType.MASS_DISCONNECTION,
      });

      expect(eventsMock.emit).toHaveBeenCalledWith('notification.created', {
        notification: expect.objectContaining({ type: NotificationType.MASS_DISCONNECTION, centreId: null }),
        recipientUserIds: ['user-platform'],
      });
    });

    it('targets centre admins too for a centre-scoped alert and dedupes overlapping admins', async () => {
      prismaMock.user.findMany.mockResolvedValue([platformAdmin, { ...centreAdmin }]);
      prismaMock.centreUser.findMany.mockResolvedValue([
        { user: { ...centreAdmin, role: UserRole.CENTRE_ADMIN, status: 'ACTIVE' } },
        // A platform admin who is ALSO a centre admin must not get a duplicate row.
        { user: { ...platformAdmin, role: UserRole.CENTRE_ADMIN, status: 'ACTIVE' } },
        // An inactive centre admin must be skipped.
        { user: { ...centreAdmin, id: 'user-inactive', role: UserRole.CENTRE_ADMIN, status: 'INACTIVE' } },
      ]);
      prismaMock.notification.createMany.mockResolvedValue({ count: 2 });

      await service.onOperationalAlert({
        alert: {
          id: 'alert-2',
          type: OperationalAlertType.CAPACITY_REACHED,
          severity: 'WARNING',
          centreId,
          examId: 'exam-1',
          message: 'Capacity reached at the centre',
          metadata: { capacity: 20 },
          createdAt: new Date(),
        } as any,
      });

      const rows = prismaMock.notification.createMany.mock.calls[0][0].data;
      expect(rows).toHaveLength(2);
      const userIds = rows.map((r: { recipientUserId: string }) => r.recipientUserId).sort();
      expect(userIds).toEqual(['user-centre', 'user-platform']);
    });

    it('is a no-op when there are no recipients', async () => {
      prismaMock.user.findMany.mockResolvedValue([]);

      await service.onOperationalAlert({
        alert: { type: OperationalAlertType.EXAMINATION_INCIDENT, severity: 'CRITICAL', centreId: null } as any,
      });

      expect(prismaMock.notification.createMany).not.toHaveBeenCalled();
      expect(eventsMock.emit).not.toHaveBeenCalled();
    });
  });

  describe('email/SMS dispatch', () => {
    it('sends CRITICAL alerts through a configured email provider and records SENT', async () => {
      (service as any).providers = { email: { channel: 'EMAIL', name: 'smtp', send: jest.fn().mockResolvedValue(undefined) }, sms: null };
      prismaMock.user.findMany.mockResolvedValue([platformAdmin]);
      prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
      prismaMock.notification.create.mockResolvedValue({ id: 'n-1' });
      prismaMock.notification.update.mockResolvedValue({ id: 'n-1', status: NotificationStatus.SENT });

      await service.onOperationalAlert({
        alert: { type: OperationalAlertType.EXAMINATION_INCIDENT, severity: 'CRITICAL', centreId: null } as any,
      });

      const emailRow = prismaMock.notification.create.mock.calls[0][0].data;
      expect(emailRow).toMatchObject({ channel: NotificationChannel.EMAIL, status: NotificationStatus.PENDING });
      expect(prismaMock.notification.update).toHaveBeenCalledWith({
        where: { id: 'n-1' },
        data: expect.objectContaining({ status: NotificationStatus.SENT, provider: 'smtp' }),
      });
      const provider = (service as any).providers.email;
      expect(provider.send).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'platform@miva.university', subject: 'Examination incident' }),
      );
    });

    it('suppresses email/SMS below the configured severity threshold (default CRITICAL)', async () => {
      (service as any).providers = { email: { channel: 'EMAIL', name: 'smtp', send: jest.fn() }, sms: null };
      prismaMock.user.findMany.mockResolvedValue([platformAdmin]);
      prismaMock.notification.createMany.mockResolvedValue({ count: 1 });

      await service.onOperationalAlert({
        alert: { type: OperationalAlertType.CAPACITY_REACHED, severity: 'WARNING', centreId } as any,
      });

      expect(prismaMock.notification.create).not.toHaveBeenCalled();
    });

    it('marks the notification FAILED when the provider throws', async () => {
      (service as any).providers = { email: { channel: 'EMAIL', name: 'smtp', send: jest.fn().mockRejectedValue(new Error('SMTP refused connection')) }, sms: null };
      prismaMock.user.findMany.mockResolvedValue([platformAdmin]);
      prismaMock.notification.createMany.mockResolvedValue({ count: 1 });
      prismaMock.notification.create.mockResolvedValue({ id: 'n-1' });

      await service.onOperationalAlert({
        alert: { type: OperationalAlertType.EXAMINATION_INCIDENT, severity: 'CRITICAL', centreId: null } as any,
      });

      expect(prismaMock.notification.update).toHaveBeenCalledWith({
        where: { id: 'n-1' },
        data: expect.objectContaining({
          status: NotificationStatus.FAILED,
          errorMessage: 'SMTP refused connection',
        }),
      });
    });
  });

  describe('markRead', () => {
    it('rejects marking another user\'s notification as read', async () => {
      prismaMock.notification.findUnique.mockResolvedValue({ id: 'n-1', recipientUserId: 'someone-else' });

      await expect(service.markRead('user-platform', 'n-1')).rejects.toThrow('Notification not found.');
      expect(prismaMock.notification.update).not.toHaveBeenCalled();
    });

    it('marks the caller\'s own notification read', async () => {
      prismaMock.notification.findUnique.mockResolvedValue({ id: 'n-1', recipientUserId: 'user-platform', readAt: null });
      prismaMock.notification.update.mockResolvedValue({ id: 'n-1', readAt: new Date() });

      await service.markRead('user-platform', 'n-1');

      expect(prismaMock.notification.update).toHaveBeenCalledWith({
        where: { id: 'n-1' },
        data: { readAt: expect.any(Date) },
      });
    });
  });

  describe('listForUser', () => {
    it('scopes the inbox to the caller and derives unread count', async () => {
      prismaMock.notification.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
      prismaMock.notification.findMany.mockResolvedValue([
        { id: 'n-1', type: NotificationType.MASS_DISCONNECTION, title: 'Mass disconnection', body: 'x', metadata: null, recipientCentreId: centreId, readAt: null, createdAt: new Date() },
      ]);

      const result = await service.listForUser('user-platform', { page: 1, pageSize: 25 });

      expect(prismaMock.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ recipientUserId: 'user-platform' }) }),
      );
      expect(result.items[0]).toMatchObject({ centreId, type: NotificationType.MASS_DISCONNECTION });
      expect(result.unread).toBe(1);
      expect(result.total).toBe(3);
    });
  });

  describe('sendTest', () => {
    it('falls back to mock providers when none are configured', async () => {
      (service as any).providers = { email: null, sms: null };
      prismaMock.user.findUnique.mockResolvedValue({ name: 'Platform Admin', email: 'platform@miva.university' });

      const result = await service.sendTest('user-platform');

      expect(result).toEqual({ ok: true, email: 'mock-email', sms: 'mock-sms' });
    });
  });
});
