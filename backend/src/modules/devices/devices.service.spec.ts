import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ForbiddenException } from '@nestjs/common';
import { CentreStatus, DeviceSessionStatus, DeviceStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { DevicesService } from './devices.service';

describe('DevicesService', () => {
  let service: DevicesService;
  let prisma: {
    centre: { findUnique: jest.Mock };
    device: { count: jest.Mock; upsert: jest.Mock; update: jest.Mock; updateMany: jest.Mock; findUnique: jest.Mock };
    deviceSession: { create: jest.Mock; update: jest.Mock; updateMany: jest.Mock; findMany: jest.Mock; findUnique: jest.Mock };
    examSession: { findFirst: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let events: { emit: jest.Mock };

  beforeEach(async () => {
    prisma = {
      centre: { findUnique: jest.fn() },
    device: { count: jest.fn(), upsert: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn() },
    deviceSession: { create: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
    examSession: { findFirst: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((arg: unknown) => {
        // DevicesService uses both the callback form (connect) and the
        // array form (heartbeat/disconnect/reconcile) — support both, using
        // the same mock object as the interactive transaction's `tx`.
        if (typeof arg === 'function') return (arg as (tx: unknown) => unknown)(prisma);
        return Promise.all(arg as Promise<unknown>[]);
      }),
    };
    events = { emit: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        DevicesService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = moduleRef.get(DevicesService);
  });

  describe('connect', () => {
    it('rejects when the centre is not active', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.SUSPENDED, maxConcurrentDevices: 10 });

      await expect(service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.device.upsert).not.toHaveBeenCalled();
    });

    it('rejects when the centre is already at its concurrent device limit', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.count.mockResolvedValue(5);

      await expect(service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.device.upsert).not.toHaveBeenCalled();
    });

    it('excludes the connecting deviceIdentifier itself from the active count (reconnect case)', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.count.mockResolvedValue(4);
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.create.mockResolvedValue({ id: 'session-1', deviceId: 'device-1' });

      await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(prisma.device.count).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ deviceIdentifier: { not: 'dev-1' } }) }),
      );
    });

    it('creates a device + device session and emits a summary-changed event on success', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.count.mockResolvedValue(0);
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.create.mockResolvedValue({ id: 'session-1', deviceId: 'device-1' });

      const { device, deviceSession } = await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(device.id).toBe('device-1');
      expect(deviceSession.id).toBe('session-1');
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
    });

    it('rejects reconnecting a BLOCKED device — a block must survive an immediate reconnect attempt', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.BLOCKED });

      await expect(service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.device.upsert).not.toHaveBeenCalled();
    });

    it('rejects a deviceIdentifier that already belongs to a different centre', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-2', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.OFFLINE });

      await expect(service.connect({ centreId: 'centre-2', deviceIdentifier: 'dev-1' })).rejects.toThrow(ForbiddenException);
      expect(prisma.device.upsert).not.toHaveBeenCalled();
    });

    it('closes out any dangling active session(s) for the same device before creating the new one', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.ONLINE });
      prisma.device.count.mockResolvedValue(0);
      prisma.deviceSession.findMany.mockResolvedValue([{ id: 'session-old' }]);
      prisma.examSession.findFirst.mockResolvedValue(null);
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });
      prisma.deviceSession.create.mockResolvedValue({ id: 'session-2', deviceId: 'device-1' });

      await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deviceId: 'device-1' }),
          data: expect.objectContaining({ status: DeviceSessionStatus.OFFLINE }),
        }),
      );
    });

    it('preserves the bound session and keeps the seat IN_EXAMINATION when reconnecting mid-exam', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.IN_EXAMINATION });
      prisma.device.count.mockResolvedValue(0);
      prisma.deviceSession.findMany.mockResolvedValue([{ id: 'session-live' }, { id: 'session-stray' }]);
      prisma.examSession.findFirst.mockResolvedValue({ deviceSessionId: 'session-live' });
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });
      prisma.deviceSession.update.mockResolvedValue({ id: 'session-live', deviceId: 'device-1' });

      const { device, deviceSession } = await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(deviceSession.id).toBe('session-live');
      expect(prisma.deviceSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-live' },
          data: expect.objectContaining({ status: DeviceSessionStatus.IN_EXAMINATION, disconnectedAt: null }),
        }),
      );
      expect(prisma.deviceSession.create).not.toHaveBeenCalled();
      // The device row must not be downgraded to ONLINE by the reconnect...
      expect(prisma.device.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ status: DeviceStatus.IN_EXAMINATION }),
        }),
      );
      // ...and only the stray sessions are closed out — never the bound one.
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ deviceId: 'device-1', id: { not: 'session-live' } }),
        }),
      );
      expect(device.id).toBe('device-1');
    });

    it('behaves as a plain fresh connect when no live exam session is bound to prior rows', async () => {
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.OFFLINE });
      prisma.device.count.mockResolvedValue(0);
      prisma.deviceSession.findMany.mockResolvedValue([{ id: 'session-old' }]);
      prisma.examSession.findFirst.mockResolvedValue(null);
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.create.mockResolvedValue({ id: 'session-new', deviceId: 'device-1' });

      const { deviceSession } = await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(deviceSession.id).toBe('session-new');
      expect(prisma.deviceSession.create).toHaveBeenCalled();
      expect(prisma.device.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ status: DeviceStatus.ONLINE }) }),
      );
    });

    it('revives a mid-exam seat even when disconnect already closed the bound row (socket blip)', async () => {
      // Sequence: exam starts (device IN_EXAMINATION) → socket blips →
      // disconnect() marks BOTH the device and its bound session OFFLINE →
      // socket.io auto-reconnects. The resume evidence lives in the
      // ExamSession row, not the session's current status, so the bound
      // DeviceSession must still be found among recent rows of ANY status.
      prisma.centre.findUnique.mockResolvedValue({ id: 'centre-1', status: CentreStatus.ACTIVE, maxConcurrentDevices: 5 });
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1', status: DeviceStatus.OFFLINE });
      prisma.device.count.mockResolvedValue(0);
      prisma.deviceSession.findMany.mockResolvedValue([{ id: 'session-bound' }]);
      prisma.examSession.findFirst.mockResolvedValue({ deviceSessionId: 'session-bound' });
      prisma.device.upsert.mockResolvedValue({ id: 'device-1', deviceIdentifier: 'dev-1', centreId: 'centre-1' });
      prisma.deviceSession.update.mockResolvedValue({ id: 'session-bound', deviceId: 'device-1' });

      const { device } = await service.connect({ centreId: 'centre-1', deviceIdentifier: 'dev-1' });

      expect(prisma.deviceSession.create).not.toHaveBeenCalled();
      expect(prisma.deviceSession.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'session-bound' },
          data: expect.objectContaining({ status: DeviceSessionStatus.IN_EXAMINATION, disconnectedAt: null }),
        }),
      );
      expect(prisma.device.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: expect.objectContaining({ status: DeviceStatus.IN_EXAMINATION }) }),
      );
      expect(device.id).toBe('device-1');
    });
  });

  describe('heartbeat', () => {
    it('updates both the device and its session', async () => {
      prisma.device.update.mockResolvedValue(undefined);
      prisma.deviceSession.update.mockResolvedValue(undefined);

      await service.heartbeat('device-1', 'session-1');

      expect(prisma.device.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'device-1' } }));
      expect(prisma.deviceSession.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'session-1' } }));
    });
  });

  describe('disconnect', () => {
    it('marks the device OFFLINE, closes the session, and emits a summary-changed event', async () => {
      prisma.device.findUnique.mockResolvedValue({ centreId: 'centre-1' });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });

      await service.disconnect('device-1', 'session-1');

      expect(prisma.device.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'device-1', status: { not: DeviceStatus.BLOCKED } }),
          data: expect.objectContaining({ status: DeviceStatus.OFFLINE }),
        }),
      );
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'session-1', status: { not: DeviceSessionStatus.BLOCKED } }),
          data: expect.objectContaining({ status: DeviceSessionStatus.OFFLINE }),
        }),
      );
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
    });

    it('guards the update with a status-not-BLOCKED filter so a forced disconnect right after block() cannot undo it', async () => {
      prisma.device.findUnique.mockResolvedValue({ centreId: 'centre-1' });
      prisma.device.updateMany.mockResolvedValue({ count: 0 }); // 0 rows matched — device was BLOCKED, guard held
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 0 });

      await service.disconnect('device-1', 'session-1');

      // The guard is expressed in the query itself (status: { not: BLOCKED }) —
      // a real DB honours it even though this mock can't simulate the no-op.
      expect(prisma.device.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ status: { not: DeviceStatus.BLOCKED } }) }),
      );
    });
  });

  describe('reconcileStaleDevices', () => {
    it('does nothing when there are no stale sessions', async () => {
      prisma.deviceSession.findMany.mockResolvedValue([]);

      await service.reconcileStaleDevices();

      expect(prisma.deviceSession.updateMany).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('marks stale sessions and devices OFFLINE and emits one event per affected centre', async () => {
      prisma.deviceSession.findMany.mockResolvedValue([
        { id: 'session-1', deviceId: 'device-1', centreId: 'centre-1' },
        { id: 'session-2', deviceId: 'device-2', centreId: 'centre-2' },
      ]);
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 2 });
      prisma.device.updateMany.mockResolvedValue({ count: 2 });

      await service.reconcileStaleDevices();

      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['session-1', 'session-2'] } } }),
      );
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-2' });
    });

    it('refreshes (does not flip offline) a heartbeat-stale session whose socket is still genuinely connected', async () => {
      prisma.deviceSession.findMany.mockResolvedValue([
        { id: 'session-1', deviceId: 'device-1', centreId: 'centre-1' }, // socket still connected — throttled tab, not a real drop
        { id: 'session-2', deviceId: 'device-2', centreId: 'centre-2' }, // no live socket — genuinely dropped
      ]);
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });

      await service.reconcileStaleDevices(new Set(['session-1']));

      // session-1 is refreshed, not marked OFFLINE
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['session-1'] } }, data: expect.objectContaining({ lastHeartbeatAt: expect.any(Date) }) }),
      );
      // session-2 is the only one flipped OFFLINE
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['session-2'] } }, data: expect.objectContaining({ status: DeviceSessionStatus.OFFLINE }) }),
      );
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-2' });
      expect(events.emit).not.toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
    });

    it('does not flip anything offline (or emit) when every stale-looking session still has a live socket', async () => {
      prisma.deviceSession.findMany.mockResolvedValue([{ id: 'session-1', deviceId: 'device-1', centreId: 'centre-1' }]);
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });

      await service.reconcileStaleDevices(new Set(['session-1']));

      expect(prisma.deviceSession.updateMany).toHaveBeenCalledTimes(1); // the refresh call only
      expect(events.emit).not.toHaveBeenCalled();
    });
  });

  describe('block/unblock', () => {
    it('blocks a device, closes its active session, and emits both summary-changed and blocked events', async () => {
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', centreId: 'centre-1' });
      prisma.device.update.mockResolvedValue({ id: 'device-1', status: DeviceStatus.BLOCKED });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.block('device-1');

      expect(result.status).toBe(DeviceStatus.BLOCKED);
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
      expect(events.emit).toHaveBeenCalledWith('device.blocked', { deviceId: 'device-1' });
    });

    it('unblocks a device back to OFFLINE (not ONLINE) — it must reconnect honestly', async () => {
      prisma.device.findUnique.mockResolvedValue({ id: 'device-1', centreId: 'centre-1' });
      prisma.device.update.mockResolvedValue({ id: 'device-1', status: DeviceStatus.OFFLINE });

      const result = await service.unblock('device-1');

      expect(result.status).toBe(DeviceStatus.OFFLINE);
      expect(prisma.device.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: DeviceStatus.OFFLINE } }),
      );
    });
  });

  describe('releaseFromExamination', () => {
    it('returns without doing anything when there is no bound device session', async () => {
      await service.releaseFromExamination(null);

      expect(prisma.deviceSession.findUnique).not.toHaveBeenCalled();
      expect(prisma.deviceSession.updateMany).not.toHaveBeenCalled();
    });

    it('clears IN_EXAMINATION on both the session and device back to ONLINE and emits a summary event', async () => {
      prisma.deviceSession.findUnique.mockResolvedValue({ id: 'session-1', deviceId: 'device-1', centreId: 'centre-1' });
      prisma.deviceSession.updateMany.mockResolvedValue({ count: 1 });
      prisma.device.updateMany.mockResolvedValue({ count: 1 });

      await service.releaseFromExamination('session-1');

      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith({
        where: { id: 'session-1', status: DeviceSessionStatus.IN_EXAMINATION },
        data: { status: DeviceSessionStatus.ONLINE },
      });
      expect(prisma.device.updateMany).toHaveBeenCalledWith({
        where: { id: 'device-1', status: DeviceStatus.IN_EXAMINATION },
        data: { status: DeviceStatus.ONLINE },
      });
      expect(events.emit).toHaveBeenCalledWith('device.summary-changed', { centreId: 'centre-1' });
    });

    it('never resurrects a session/device that is not IN_EXAMINATION (already released, offline, or blocked)', async () => {
      prisma.deviceSession.findUnique.mockResolvedValue({ id: 'session-1', deviceId: 'device-1', centreId: 'centre-1' });

      await service.releaseFromExamination('session-1');

      // updateMany with a status guard → a zero-match is a no-op, not a flip.
      expect(prisma.deviceSession.updateMany).toHaveBeenCalledWith({
        where: { id: 'session-1', status: DeviceSessionStatus.IN_EXAMINATION },
        data: { status: DeviceSessionStatus.ONLINE },
      });
      expect(prisma.device.updateMany).toHaveBeenCalledWith({
        where: { id: 'device-1', status: DeviceStatus.IN_EXAMINATION },
        data: { status: DeviceStatus.ONLINE },
      });
    });
  });
});
