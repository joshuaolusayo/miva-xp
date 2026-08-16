'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDeleteExamPeriod } from '@/hooks/use-exam-periods';
import { ApiError } from '@/lib/api-client';
import type { ExamPeriod } from '@/types/api';

/**
 * Delete-confirmation for an exam period. Deleting never deletes the exams
 * themselves (periodId → null), but it PERMANENTLY PURGES every student's
 * centre selection for the period. Because that is data loss, the admin must
 * type the period's name before the delete button is enabled.
 */
export function ExamPeriodDeleteDialog({
  period,
  onClose,
}: {
  period: ExamPeriod;
  onClose: () => void;
}) {
  const deletePeriod = useDeleteExamPeriod();
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const memberCount = period._count?.exams ?? 0;
  const selectionCount = period._count?.selections ?? 0;
  const confirmed = confirmText.trim() === period.name;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleDelete() {
    if (!confirmed) return;
    setError(null);
    try {
      const result = await deletePeriod.mutateAsync(period.id);
      toast.success(
        `"${period.name}" deleted — ${result.detachedExams ?? 0} exam(s) detached, ${result.purgedSelections ?? 0} student selection(s) removed.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete this exam period.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-background border border-border shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-sm font-bold text-foreground">Delete exam period</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-sm text-foreground">
            Delete <span className="font-semibold">{period.name}</span>? This cannot be undone.
          </p>

          {selectionCount > 0 && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2">
              {selectionCount} student centre selection(s) for this period will be{' '}
              <span className="font-bold">permanently removed</span>. Affected students will have to select a centre
              again if the period is recreated.
            </p>
          )}

          {memberCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {memberCount} examination(s) attached to it will be detached — the exams themselves are untouched, they
              just stop having a student-selection step.
            </p>
          )}

          <div className="space-y-1.5">
            <label htmlFor="confirmDelete" className="text-sm font-medium text-foreground">
              Type <span className="font-mono text-xs">{period.name}</span> to confirm
            </label>
            <Input
              id="confirmDelete"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={!confirmed || deletePeriod.isPending}>
              {deletePeriod.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete period
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
