'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarCheck, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useUpdateExam } from '@/hooks/use-exams';
import { ApiError } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/utils';
import type { ExamPeriod } from '@/types/api';

interface CentreSelectionPanelProps {
  examId: string;
  editable: boolean;
  bypassCentreClearance: boolean;
  period?: ExamPeriod | null;
}

/**
 * Sign-in clearance settings (spec section 96). Centre SELECTION itself is per
 * exam PERIOD (one choice per student per period — see the exam-periods
 * module); the only per-examination switch left here is the "bypass" that
 * suspends the clearance check entirely (96.4), editable even while LIVE.
 */
export function CentreSelectionPanel({ examId, editable, bypassCentreClearance, period }: CentreSelectionPanelProps) {
  const updateExam = useUpdateExam(examId);
  const [bypass, setBypass] = useState(bypassCentreClearance);
  const [saving, setSaving] = useState(false);

  const dirty = bypass !== bypassCentreClearance;

  async function handleSave() {
    setSaving(true);
    try {
      await updateExam.mutateAsync({ bypassCentreClearance: bypass });
      toast.success('Clearance settings updated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update these settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-1.5">
          <CalendarCheck className="h-3.5 w-3.5" /> Sign-in clearance
        </CardTitle>
        <CardDescription>
          Students pick ONE writing centre per exam period — that choice applies to every exam in the period and, once
          made, only an admin can change it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {period && (
          <div className="rounded-lg border border-border px-3 py-2.5 text-sm">
            <p className="font-medium text-foreground">Exam period: {period.name}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {fmtDateTime(period.startsAt)} → {fmtDateTime(period.endsAt)}
            </p>
          </div>
        )}
        {!period && (
          <p className="text-xs text-muted-foreground rounded-lg border border-border px-3 py-2.5">
            This examination is not attached to an exam period, so students have no selection step for it.
          </p>
        )}

        <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-foreground">Bypass sign-in clearance</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {bypassCentreClearance ? (
                <Badge variant="destructive">ON — any student may write at any centre</Badge>
              ) : (
                'Off — students may only write at their selected centre.'
              )}
            </p>
          </div>
          <input
            type="checkbox"
            checked={bypass}
            onChange={(e) => setBypass(e.target.checked)}
            disabled={!editable}
            className="h-4 w-4 accent-primary"
          />
        </label>

        {editable && (
          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={!dirty || saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save settings
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
