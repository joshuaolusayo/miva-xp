'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

interface SuspendReasonDialogProps {
  open: boolean;
  centreName: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

const MIN_REASON_LENGTH = 3;

/**
 * A deliberately lightweight modal (no portal/focus-trap library) — the
 * backend requires a `reason` string for every suspension (spec's audit
 * trail requirement), so this is the minimal UI needed to collect one.
 */
export function SuspendReasonDialog({ open, centreName, isPending, onCancel, onConfirm }: SuspendReasonDialogProps) {
  const [reason, setReason] = useState('');

  if (!open) return null;

  const trimmed = reason.trim();
  const isValid = trimmed.length >= MIN_REASON_LENGTH;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-elevated space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Suspend {centreName}?</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Devices at this centre will be unable to authenticate until it is reactivated. This is recorded in the audit
            log.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="suspend-reason" className="text-xs">
            Reason
          </Label>
          <textarea
            id="suspend-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="e.g. Repeated device-sharing violations reported by the invigilator."
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
          {reason.length > 0 && !isValid && (
            <p className="text-[11px] text-destructive">Enter at least {MIN_REASON_LENGTH} characters.</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => onConfirm(trimmed)} disabled={!isValid || isPending}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Suspend centre
          </Button>
        </div>
      </div>
    </div>
  );
}
