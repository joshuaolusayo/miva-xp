'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, ChevronDown, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api-client';
import type { CentreExamLink } from '@/lib/exam-types';
import { StudentSignInForm } from './student-sign-in-form';

function formatWindow(start: string, end: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };
  return `${new Date(start).toLocaleString('en-NG', opts)} – ${new Date(end).toLocaleString('en-NG', opts)}`;
}

/**
 * Mode A of the exam picker — the centre-authenticated view (spec section
 * 21). Lists the exams this CBT centre hosts (GET /exam-access/centre/exams)
 * and expands a student sign-in panel per exam. Uses the centre principal's
 * token, which the parent page guarantees is active.
 */
export function CentreExamList({ centreId }: { centreId: string }) {
  const [exams, setExams] = useState<CentreExamLink[] | null>(null);
  const [openExamId, setOpenExamId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setExams(null);
    setError(null);
    setOpenExamId(null);
    api
      .get<CentreExamLink[]>('/exam-access/centre/exams')
      .then((data) => {
        if (!cancelled) setExams(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load examinations.');
      });
    return () => {
      cancelled = true;
    };
  }, [centreId]);

  if (error) {
    return (
      <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
    );
  }

  if (!exams) {
    return (
      <div className="flex items-center justify-center py-8 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading examinations…
      </div>
    );
  }

  if (exams.length === 0) {
    return (
      <p className="text-sm text-muted-foreground bg-card border border-border rounded-lg px-4 py-3">
        No examinations are currently available at this centre. Check with the centre administrator.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {exams.map(({ examId, exam, capacity }) => {
        const open = openExamId === examId;
        return (
          <div key={examId} className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
            <button
              onClick={() => setOpenExamId(open ? null : examId)}
              className="w-full flex items-center gap-4 p-4 text-left transition-colors hover:bg-accent/50"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-primary font-semibold uppercase">{exam.code}</span>
                  {exam.status === 'LIVE' && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-green-700 bg-green-100 rounded-full px-2 py-0.5">
                      Live
                    </span>
                  )}
                </div>
                <p className="font-semibold text-foreground break-words mt-0.5">{exam.name}</p>
                <p className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {formatWindow(exam.scheduledStartAt, exam.scheduledEndAt)}
                  <span className="mx-0.5">·</span>
                  {Math.round(exam.durationSeconds / 60)} min
                  {capacity != null && (
                    <>
                      <span className="mx-0.5">·</span>capacity {capacity}
                    </>
                  )}
                </p>
              </div>
              <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
            </button>

            {open && (
              <div className="border-t border-border px-4 py-4">
                <p className="text-sm text-muted-foreground mb-3">
                  The centre admin will confirm your identity. Enter the Matric Number and password issued to you to begin.
                </p>
                <StudentSignInForm examId={examId} examCode={exam.code} centreId={centreId} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
