'use client';

import { toast } from 'sonner';
import { Check, Radio } from 'lucide-react';
import { OperationalAlertSeverity, OperationalAlertType } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAcknowledgeAlert, useAlerts } from '@/hooks/use-monitoring';
import { ApiError } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/utils';
import type { OperationalAlertRecord } from '@/types/api';

const SEVERITY_VARIANT: Record<OperationalAlertSeverity, 'success' | 'warning' | 'destructive' | 'outline'> = {
  INFO: 'outline',
  WARNING: 'warning',
  CRITICAL: 'destructive',
};

const TYPE_LABEL: Record<OperationalAlertType, string> = {
  CAPACITY_REACHED: 'Capacity reached',
  LOW_AVAILABILITY: 'Low availability',
  MASS_DISCONNECTION: 'Mass disconnection',
  UNEXPECTED_DEVICE_COUNT: 'Unexpected device count',
  EXAMINATION_INCIDENT: 'Examination incident',
};

/** Operational alert feed (spec section 50) — newest first, acknowledged ones dimmed. */
export function AlertFeed() {
  const { data, isLoading } = useAlerts({ pageSize: 20 });
  const acknowledge = useAcknowledgeAlert();

  async function handleAcknowledge(alert: OperationalAlertRecord) {
    try {
      await acknowledge.mutateAsync(alert.id);
      toast.success('Alert acknowledged.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not acknowledge this alert.');
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-card">
      <div className="flex items-center justify-between px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold text-foreground">Operational alerts</h2>
        </div>
        <span className="text-xs text-muted-foreground">{isLoading ? '…' : (data?.total ?? 0)} recent</span>
      </div>
      <ul className="divide-y divide-border">
        {isLoading && <li className="px-5 py-8 text-center text-sm text-muted-foreground">Loading alerts…</li>}
        {!isLoading && (data?.items.length ?? 0) === 0 && (
          <li className="px-5 py-8 text-center text-sm text-muted-foreground">
            No alerts right now — the platform is healthy.
          </li>
        )}
        {data?.items.map((alert) => (
          <li key={alert.id} className={`px-5 py-3.5 ${alert.acknowledgedAt ? 'opacity-50' : ''}`}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={SEVERITY_VARIANT[alert.severity]}>{alert.severity}</Badge>
                  <span className="text-sm font-medium text-foreground">{TYPE_LABEL[alert.type] ?? alert.type}</span>
                  {alert.centre && (
                    <span className="text-xs text-muted-foreground">
                      {alert.centre.centreId} · {alert.centre.name}
                    </span>
                  )}
                  {alert.exam && <span className="text-xs text-muted-foreground">{alert.exam.code}</span>}
                </div>
                <p className="mt-1 text-sm text-foreground/90">{alert.message}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{fmtDateTime(alert.createdAt)}</p>
              </div>
              {!alert.acknowledgedAt && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleAcknowledge(alert)}
                  disabled={acknowledge.isPending}
                >
                  <Check className="h-3.5 w-3.5" /> Acknowledge
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
