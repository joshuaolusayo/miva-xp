import { NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import {
  CentreStatus,
  DeviceStatus,
  OperationalAlertSeverity,
  OperationalAlertType,
} from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { MonitoringAlertsService } from './monitoring-alerts.service';

describe('MonitoringAlertsService', () => {
  let service: MonitoringAlertsService;
  let prisma: {
    operationalAlert: { findFirst: jest.Mock; create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; count: jest.Mock; findMany: jest.Mock };
    centre: { findUnique: jest.Mock };
    exam: { findUnique: jest.Mock };
    device: { count: jest.Mock };
    $transaction: jest.Mock;
  };
  let events: { emit: jest.Mock };

  beforeEach(async () => {
    prisma = {
      operationalAlert: {
        findFirst: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      centre: { findUnique: jest.fn() },
      exam: { findUnique: jest.fn() },
      device: { count: jest.fn() },
      $transaction: jest.fn((arg: unknown) => (Array.isArray(arg) ? Promise.all(arg) : arg)),
    };
    events = { emit: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        MonitoringAlertsService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = moduleRef.get(MonitoringAlertsService);
  });

  describe('record', () => {
    it('creates an alert and emits monitoring.alert when no recent one exists for the scope', async () => {
      prisma.operationalAlert.findFirst.mockResolvedValue(null);
      prisma.operationalAlert.create.mockResolvedValue({ id: 'alert-1', type: OperationalAlertType.CAPACITY_REACHED });

      const alert = await service.record({
        type: OperationalAlertType.CAPACITY_REACHED,
        severity: OperationalAlertSeverity.WARNING,
        centreId: 'centre-1',
        examId: 'exam-1',
        message: 'At capacity.',
      });

      expect(alert).toEqual({ id: 'alert-1', type: OperationalAlertType.CAPACITY_REACHED });
      expect(events.emit).toHaveBeenCalledWith('monitoring.alert', {
        alert: { id: 'alert-1', type: OperationalAlertType.CAPACITY_REACHED },
      });
    });

    it('debounces — a recent unacknowledged alert of the same scope suppresses a duplicate', async () => {
      prisma.operationalAlert.findFirst.mockResolvedValue({ id: 'alert-1' });

      const alert = await service.record({
        type: OperationalAlertType.CAPACITY_REACHED,
        severity: OperationalAlertSeverity.WARNING,
        centreId: 'centre-1',
        message: 'At capacity.',
      });

      expect(alert).toBeNull();
      expect(prisma.operationalAlert.create).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });
  });

  describe('acknowledge', () => {
    it('throws for an unknown alert', async () => {
      prisma.operationalAlert.findUnique.mockResolvedValue(null);

      await expect(service.acknowledge('alert-1', 'user-1')).rejects.toThrow(NotFoundException);
    });

    it('records the acknowledging actor', async () => {
      prisma.operationalAlert.findUnique.mockResolvedValue({ id: 'alert-1' });
      prisma.operationalAlert.update.mockResolvedValue({ id: 'alert-1', acknowledgedBy: 'user-1' });

      const result = await service.acknowledge('alert-1', 'user-1');

      expect(prisma.operationalAlert.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ acknowledgedBy: 'user-1' }) }),
      );
      expect(result.acknowledgedBy).toBe('user-1');
    });
  });

  describe('event listeners', () => {
    it('raises LOW_AVAILABILITY when an active centre has fewer free devices than the threshold', async () => {
      prisma.centre.findUnique.mockResolvedValue({
        name: 'Lagos Hub',
        status: CentreStatus.ACTIVE,
        declaredCapacity: 10,
        _count: { devices: 3 },
      });
      prisma.device.count.mockResolvedValue(0); // available < 1
      prisma.operationalAlert.findFirst.mockResolvedValue(null);
      prisma.operationalAlert.create.mockResolvedValue({ id: 'alert-1' });

      await service.onDeviceSummaryChanged({ centreId: 'centre-1' });

      expect(prisma.operationalAlert.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ type: OperationalAlertType.LOW_AVAILABILITY, centreId: 'centre-1' }),
        }),
      );
    });

    it('ignores centres with no registered devices or that are not active', async () => {
      prisma.centre.findUnique.mockResolvedValue({
        name: 'Lagos Hub',
        status: CentreStatus.ACTIVE,
        declaredCapacity: 10,
        _count: { devices: 0 },
      });

      await service.onDeviceSummaryChanged({ centreId: 'centre-1' });

      expect(prisma.operationalAlert.create).not.toHaveBeenCalled();
      expect(prisma.device.count).not.toHaveBeenCalled();
    });

    it('raises MASS_DISCONNECTION only at or above the threshold', async () => {
      prisma.centre.findUnique.mockResolvedValue({ name: 'Lagos Hub' });
      prisma.operationalAlert.findFirst.mockResolvedValue(null);
      prisma.operationalAlert.create.mockResolvedValue({ id: 'alert-1' });

      await service.onMassDisconnected({ centreId: 'centre-1', count: 2 }); // below default 5
      expect(prisma.operationalAlert.create).not.toHaveBeenCalled();

      await service.onMassDisconnected({ centreId: 'centre-1', count: 5 });
      expect(prisma.operationalAlert.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: OperationalAlertType.MASS_DISCONNECTION,
            severity: OperationalAlertSeverity.CRITICAL,
          }),
        }),
      );
    });

    it('raises CAPACITY_REACHED scoped to the centre and exam', async () => {
      prisma.centre.findUnique.mockResolvedValue({ name: 'Lagos Hub' });
      prisma.exam.findUnique.mockResolvedValue({ name: 'JAMB 2026', code: 'JAMB-2026' });
      prisma.operationalAlert.findFirst.mockResolvedValue(null);
      prisma.operationalAlert.create.mockResolvedValue({ id: 'alert-1' });

      await service.onCapacityReached({ centreId: 'centre-1', examId: 'exam-1', capacity: 10, active: 10 });

      expect(prisma.operationalAlert.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: OperationalAlertType.CAPACITY_REACHED,
            centreId: 'centre-1',
            examId: 'exam-1',
          }),
        }),
      );
    });

    it('raises UNEXPECTED_DEVICE_COUNT when registered devices exceed declared capacity', async () => {
      prisma.centre.findUnique.mockResolvedValue({
        name: 'Lagos Hub',
        status: CentreStatus.ACTIVE,
        declaredCapacity: 2,
        _count: { devices: 5 },
      });
      prisma.device.count.mockResolvedValue(3); // not low-availability
      prisma.operationalAlert.findFirst.mockResolvedValue(null);
      prisma.operationalAlert.create.mockResolvedValue({ id: 'alert-1' });

      await service.onDeviceSummaryChanged({ centreId: 'centre-1' });

      expect(prisma.operationalAlert.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ type: OperationalAlertType.UNEXPECTED_DEVICE_COUNT }),
        }),
      );
    });
  });
});
