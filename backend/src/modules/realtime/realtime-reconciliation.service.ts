import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DevicesService } from '@/modules/devices/devices.service';
import { RealtimeGateway } from './realtime.gateway';

const SWEEP_INTERVAL_MS = 15_000;

/**
 * Periodic sweep for devices whose socket disconnect the server never
 * cleanly observed (network drop, device power loss). See
 * DevicesService.reconcileStaleDevices for the staleness window. Before
 * flipping anything OFFLINE, this asks the gateway which DeviceSessions
 * still have a genuinely-live socket — those are refreshed instead of
 * flipped, since a stale `lastHeartbeatAt` can just mean the browser
 * throttled the heartbeat timer, not that the connection actually dropped.
 * An in-process @Interval is fine for a single backend instance; if this
 * ever runs as more than one instance, replace with a BullMQ repeatable job
 * so only one worker performs the sweep — DevicesService's method signature
 * doesn't need to change either way.
 */
@Injectable()
export class RealtimeReconciliationService {
  constructor(
    private readonly devicesService: DevicesService,
    private readonly gateway: RealtimeGateway,
  ) {}

  @Interval(SWEEP_INTERVAL_MS)
  async sweep(): Promise<void> {
    const liveSessionIds = await this.gateway.getConnectedDeviceSessionIds();
    await this.devicesService.reconcileStaleDevices(liveSessionIds);
  }
}
