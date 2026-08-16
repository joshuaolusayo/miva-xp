'use client';

import { Card, CardContent } from '@/components/ui/card';
import { fmtDateTime } from '@/lib/utils';
import type { Exam } from '@/types/api';

/** Summary stat cards on the examination detail page. */
export function ExaminationStatCards({ exam }: { exam: Exam }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
      <Card>
        <CardContent className="pt-5">
          <p className="text-xs text-muted-foreground">Scheduled window</p>
          <p className="text-sm font-medium text-foreground mt-1">{fmtDateTime(exam.scheduledStartAt)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">to {fmtDateTime(exam.scheduledEndAt)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5">
          <p className="text-xs text-muted-foreground">Duration</p>
          <p className="text-sm font-medium text-foreground mt-1">{Math.round(exam.durationSeconds / 60)} minutes</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5">
          <p className="text-xs text-muted-foreground">Questions (current version)</p>
          <p className="text-sm font-medium text-foreground mt-1">{exam.questionCount ?? 0} — v{exam.version}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5">
          <p className="text-xs text-muted-foreground">Scoring</p>
          <p className="text-sm font-medium text-foreground mt-1">
            {exam.maxScore ?? '—'} max{exam.passMark != null ? ` / ${exam.passMark} to pass` : ''}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
