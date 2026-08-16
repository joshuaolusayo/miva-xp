'use client';

import { toast } from 'sonner';
import { Ban, MonitorSmartphone } from 'lucide-react';
import { DeviceStatus } from '@shared/enums';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useBlockDevice, useDeviceSummary, useDevices, useUnblockDevice } from '@/hooks/use-devices';
import { ApiError } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/utils';

const DEVICE_STATUS_VARIANT: Record<DeviceStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ONLINE: 'success',
  IN_EXAMINATION: 'success',
  IDLE: 'warning',
  CONNECTING: 'warning',
  OFFLINE: 'secondary',
  BLOCKED: 'destructive',
};

const ACTIVE_DEVICE_STATUSES: DeviceStatus[] = [
  DeviceStatus.ONLINE,
  DeviceStatus.IN_EXAMINATION,
  DeviceStatus.IDLE,
  DeviceStatus.CONNECTING,
];

/** Self-contained: owns its own data fetching/mutations so the parent centre detail page doesn't have to wire them through. */
export function ConnectedDevicesCard({ centreId }: { centreId: string }) {
  const { data: deviceSummary } = useDeviceSummary(centreId);
  const { data: devicesPage } = useDevices({ centreId, pageSize: 6 });
  const blockDevice = useBlockDevice();
  const unblockDevice = useUnblockDevice();

  async function handleDeviceBlockToggle(deviceId: string, status: DeviceStatus) {
    try {
      if (status === DeviceStatus.BLOCKED) {
        await unblockDevice.mutateAsync(deviceId);
        toast.success('Device unblocked. It must reconnect to come back online.');
      } else {
        await blockDevice.mutateAsync(deviceId);
        toast.success('Device blocked and disconnected.');
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update this device.');
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-1.5">
          <MonitorSmartphone className="h-3.5 w-3.5" /> Connected devices
        </CardTitle>
        <CardDescription>
          {deviceSummary
            ? `${ACTIVE_DEVICE_STATUSES.reduce((sum, s) => sum + (deviceSummary.byStatus[s] ?? 0), 0)} online now${
                deviceSummary.capacity != null ? ` of ${deviceSummary.capacity} allowed` : ''
              }`
            : 'Live once this centre connects a device.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {(devicesPage?.items.length ?? 0) === 0 && (
          <p className="text-xs text-muted-foreground">No devices have connected from this centre yet.</p>
        )}
        {devicesPage?.items.map((d) => (
          <div key={d.id} className="flex items-center justify-between gap-2 text-sm rounded-lg px-2 py-1.5 hover:bg-secondary transition-colors">
            <div className="min-w-0">
              <p className="font-mono text-xs text-foreground truncate">{d.deviceIdentifier}</p>
              <p className="text-[11px] text-muted-foreground">{fmtDateTime(d.lastSeenAt)}</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Badge variant={DEVICE_STATUS_VARIANT[d.status]}>{d.status}</Badge>
              <button
                title={d.status === DeviceStatus.BLOCKED ? 'Unblock device' : 'Block device'}
                onClick={() => handleDeviceBlockToggle(d.id, d.status)}
                disabled={blockDevice.isPending || unblockDevice.isPending}
                className="text-muted-foreground hover:text-destructive transition-colors"
              >
                <Ban className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
