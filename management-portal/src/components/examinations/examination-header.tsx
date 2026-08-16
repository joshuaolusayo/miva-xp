'use client';

import { toast } from 'sonner';
import { ArrowLeft, Pencil } from 'lucide-react';
import type { UseMutationResult } from '@tanstack/react-query';
import { ExamStatus } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApiError } from '@/lib/api-client';
import type { Exam } from '@/types/api';

const STATUS_VARIANT: Record<ExamStatus, 'secondary' | 'warning' | 'success' | 'outline' | 'destructive'> = {
  DRAFT: 'secondary',
  SCHEDULED: 'warning',
  LIVE: 'success',
  PAUSED: 'warning',
  CLOSED: 'outline',
  ARCHIVED: 'outline',
};

export interface LifecycleMutations {
  schedule: UseMutationResult<Exam, unknown, string, unknown>;
  publish: UseMutationResult<Exam, unknown, string, unknown>;
  pause: UseMutationResult<Exam, unknown, string, unknown>;
  resume: UseMutationResult<Exam, unknown, string, unknown>;
  close: UseMutationResult<Exam, unknown, string, unknown>;
  archive: UseMutationResult<Exam, unknown, string, unknown>;
  reopen: UseMutationResult<Exam, unknown, string, unknown>;
}

interface ExaminationHeaderProps {
  exam: Exam;
  onBack: () => void;
  onEdit: () => void;
  mutations: LifecycleMutations;
}

/** Detail page header — back link, title/status, edit + lifecycle action buttons. */
export function ExaminationHeader({ exam, onBack, onEdit, mutations }: ExaminationHeaderProps) {
  async function runLifecycle(action: UseMutationResult<Exam, unknown, string, unknown>, successMessage: string) {
    try {
      await action.mutateAsync(exam.id);
      toast.success(successMessage);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update this examination.');
    }
  }

  return (
    <div>
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-3"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to examinations
      </button>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground">{exam.name}</h1>
            <Badge variant={STATUS_VARIANT[exam.status]}>{exam.status}</Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1 font-mono">{exam.code}</p>
        </div>
        <div className="flex items-center gap-2">
          {(exam.status === ExamStatus.DRAFT || exam.status === ExamStatus.SCHEDULED) && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" /> Edit exam
            </Button>
          )}
          {exam.status === ExamStatus.DRAFT && (
            <Button variant="outline" size="sm" onClick={() => runLifecycle(mutations.schedule, 'Examination scheduled.')} disabled={mutations.schedule.isPending}>
              Schedule
            </Button>
          )}
          {(exam.status === ExamStatus.DRAFT || exam.status === ExamStatus.SCHEDULED) && (
            <Button size="sm" onClick={() => runLifecycle(mutations.publish, 'Examination is now live.')} disabled={mutations.publish.isPending}>
              Publish (go live)
            </Button>
          )}
          {exam.status === ExamStatus.LIVE && (
            <Button variant="outline" size="sm" onClick={() => runLifecycle(mutations.pause, 'Examination paused.')} disabled={mutations.pause.isPending}>
              Pause
            </Button>
          )}
          {exam.status === ExamStatus.PAUSED && (
            <Button size="sm" onClick={() => runLifecycle(mutations.resume, 'Examination resumed.')} disabled={mutations.resume.isPending}>
              Resume
            </Button>
          )}
          {(exam.status === ExamStatus.LIVE || exam.status === ExamStatus.PAUSED) && (
            <Button variant="outline" size="sm" onClick={() => runLifecycle(mutations.close, 'Examination closed.')} disabled={mutations.close.isPending}>
              Close
            </Button>
          )}
          {exam.status === ExamStatus.CLOSED && (
            <>
              <Button size="sm" onClick={() => runLifecycle(mutations.reopen, 'Examination reopened — it is live again.')} disabled={mutations.reopen.isPending}>
                Reopen
              </Button>
              <Button variant="outline" size="sm" onClick={() => runLifecycle(mutations.archive, 'Examination archived.')} disabled={mutations.archive.isPending}>
                Archive
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
