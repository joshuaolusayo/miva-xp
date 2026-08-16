'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { ExamStatus } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { QuestionsPanel } from '@/components/exams/questions-panel';
import { CentreAssignmentPanel } from '@/components/exams/centre-assignment-panel';
import { CentreSelectionPanel } from '@/components/exams/centre-selection-panel';
import { EditExamDialog } from '@/components/exams/edit-exam-dialog';
import { useExam, useExamLifecycleAction } from '@/hooks/use-exams';
import { ExaminationHeader, type LifecycleMutations } from './examination-header';
import { ExaminationStatCards } from './examination-stat-cards';

/** Examination detail page — loads the exam, renders the header, stat cards and panels. */
export function ExaminationDetail({ examId }: { examId: string }) {
  const router = useRouter();
  const { data: exam, isLoading, isError, refetch, isRefetching } = useExam(examId);
  const [editingExam, setEditingExam] = useState(false);

  const mutations: LifecycleMutations = {
    schedule: useExamLifecycleAction('schedule'),
    publish: useExamLifecycleAction('publish'),
    pause: useExamLifecycleAction('pause'),
    resume: useExamLifecycleAction('resume'),
    close: useExamLifecycleAction('close'),
    archive: useExamLifecycleAction('archive'),
    reopen: useExamLifecycleAction('reopen'),
  };

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading examination…</div>;
  }

  if (isError || !exam) {
    return (
      <div className="max-w-md mx-auto text-center space-y-3 py-16">
        <p className="text-sm text-foreground font-medium">Could not load this examination.</p>
        <p className="text-xs text-muted-foreground">It may have been removed, or there was a network problem.</p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isRefetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? 'animate-spin' : ''}`} /> Retry
          </Button>
          <Button variant="outline" size="sm" onClick={() => router.push('/examinations')}>
            Back to examinations
          </Button>
        </div>
      </div>
    );
  }

  const editable = exam.status === ExamStatus.DRAFT || exam.status === ExamStatus.SCHEDULED;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <ExaminationHeader
        exam={exam}
        onBack={() => router.push('/examinations')}
        onEdit={() => setEditingExam(true)}
        mutations={mutations}
      />

      <ExaminationStatCards exam={exam} />

      <QuestionsPanel examId={examId} editable={editable} />
      <CentreAssignmentPanel examId={examId} editable={editable} availabilityMode={exam.availabilityMode} />
      <CentreSelectionPanel
        examId={examId}
        editable={exam.status !== ExamStatus.CLOSED && exam.status !== ExamStatus.ARCHIVED}
        bypassCentreClearance={exam.bypassCentreClearance}
        period={exam.period}
      />

      {editingExam && <EditExamDialog exam={exam} onClose={() => setEditingExam(false)} />}
    </div>
  );
}
