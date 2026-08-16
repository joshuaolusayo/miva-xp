'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAttachExamsToPeriod, useExamPeriod, useRemoveExamFromPeriod } from '@/hooks/use-exam-periods';
import { useExams } from '@/hooks/use-exams';
import { ApiError } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/utils';

/**
 * Manage which examinations belong to an exam period — the period-first view
 * of the same membership the exam form's dropdown edits. Attaching an exam
 * that belongs to another period MOVES it here; removing detaches it (the
 * exam itself is untouched either way).
 */
export function ExamPeriodMembershipDialog({
  periodId,
  periodName,
  onClose,
}: {
  periodId: string;
  periodName: string;
  onClose: () => void;
}) {
  const { data: period, isLoading } = useExamPeriod(periodId);
  const { data: allExamsPage } = useExams({ page: 1, pageSize: 200 });
  const attachExams = useAttachExamsToPeriod();
  const removeExam = useRemoveExamFromPeriod();

  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const allExams = useMemo(() => allExamsPage?.items ?? [], [allExamsPage]);
  const memberIds = useMemo(() => new Set((period?.exams ?? []).map((e) => e.id)), [period]);
  const attachable = useMemo(() => allExams.filter((e) => !memberIds.has(e.id)), [allExams, memberIds]);

  async function handleAttach() {
    if (selectedExamIds.length === 0) return;
    setError(null);
    try {
      await attachExams.mutateAsync({ id: periodId, examIds: selectedExamIds });
      toast.success(`${selectedExamIds.length} examination(s) added to ${periodName}.`);
      setSelectedExamIds([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not attach these examinations.');
    }
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="flex items-center gap-2 rounded-xl bg-background px-5 py-4 text-sm text-muted-foreground shadow-xl">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading examinations…
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-background border border-border shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-bold text-foreground">Manage examinations</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {periodName} · {period?._count?.exams ?? 0} examination(s) attached
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          <div className="space-y-1.5">
            <label htmlFor="attachExam" className="text-sm font-medium text-foreground">
              Attach examinations
            </label>
            <select
              id="attachExam"
              value={''}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedExamIds((prev) => (prev.includes(e.target.value) ? prev : [...prev, e.target.value]));
                }
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select an examination to attach…</option>
              {attachable.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.code} — {exam.name}
                </option>
              ))}
            </select>
            {attachable.length === 0 && (
              <p className="text-xs text-muted-foreground">Every examination is already in this period.</p>
            )}

            {selectedExamIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {selectedExamIds.map((id) => {
                  const exam = allExams.find((e) => e.id === id);
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-foreground"
                    >
                      {exam?.code}
                      <button onClick={() => setSelectedExamIds((prev) => prev.filter((x) => x !== id))} className="text-muted-foreground hover:text-foreground">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
                <Button
                  size="sm"
                  onClick={handleAttach}
                  disabled={attachExams.isPending || selectedExamIds.length === 0}
                >
                  {attachExams.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Attach {selectedExamIds.length}
                </Button>
              </div>
            )}
          </div>

          <div>
            <p className="text-sm font-medium text-foreground mb-2">Attached examinations</p>
            {(period?.exams ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground rounded-lg border border-border px-3 py-2.5">
                No examinations attached yet.
              </p>
            ) : (
              <div className="space-y-2">
                {(period?.exams ?? []).map((exam) => (
                  <div
                    key={exam.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">
                        <span className="font-mono">{exam.code}</span> — {exam.name}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {exam.status} · {fmtDateTime(exam.scheduledStartAt)}
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        setBusyId(exam.id);
                        setError(null);
                        try {
                          await removeExam.mutateAsync({ periodId, examId: exam.id });
                          toast.success(`${exam.code} detached from ${periodName}.`);
                        } catch (err) {
                          setError(err instanceof ApiError ? err.message : 'Could not update this examination.');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex h-8 items-center rounded-md border border-destructive/30 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-60"
                      disabled={busyId === exam.id}
                    >
                      {busyId === exam.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Detach'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
          )}
        </div>

        <div className="flex justify-end border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
