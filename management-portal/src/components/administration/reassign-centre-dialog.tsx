'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useExamPeriods } from '@/hooks/use-exam-periods';
import { useCentres } from '@/hooks/use-centres';
import { useAssignStudentCentre } from '@/hooks/use-students';
import { ApiError } from '@/lib/api-client';
import type { Student } from '@/types/api';

/**
 * Admin-mediated centre reassignment (spec sections 73/96.3) — the only way
 * to resolve a student's centre mismatch once they've made a per-period
 * selection. Requires an audited reason of at least 5 characters.
 */
export function ReassignCentreDialog({
  student,
  onClose,
}: {
  student: Student;
  onClose: () => void;
}) {
  const assignCentre = useAssignStudentCentre();
  const { data: periods } = useExamPeriods();
  const { data: centresPage } = useCentres({ page: 1, pageSize: 100, status: 'ACTIVE' });

  const periodsList = useMemo(() => periods ?? [], [periods]);
  const centres = useMemo(() => centresPage?.items ?? [], [centresPage]);

  const [periodId, setPeriodId] = useState('');
  const [centreId, setCentreId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!periodId || !centreId || reason.trim().length < 5) {
      setError('Choose an exam period and a centre, and give a reason of at least 5 characters.');
      return;
    }
    try {
      await assignCentre.mutateAsync({ id: student.id, data: { periodId, centreId, reason: reason.trim() } });
      toast.success(`Centre reassigned for ${student.studentIdentifier}.`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reassign this student.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-background border border-border shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-bold text-foreground">Reassign centre</h2>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">{student.studentIdentifier}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="reassignPeriod">Exam period</Label>
            <select
              id="reassignPeriod"
              value={periodId}
              onChange={(e) => setPeriodId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select an exam period…</option>
              {periodsList.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              The reassigned centre applies to every exam in this period.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reassignCentre">New centre</Label>
            <select
              id="reassignCentre"
              value={centreId}
              onChange={(e) => setCentreId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select a centre…</option>
              {centres.map((centre) => (
                <option key={centre.id} value={centre.id}>
                  {centre.name} ({centre.centreId})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reassignReason">Reason (required, recorded in the audit log)</Label>
            <Input
              id="reassignReason"
              placeholder="e.g. Student notified a move to the Ibadan hub for exam week."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={assignCentre.isPending}>
              {assignCentre.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Reassign
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
