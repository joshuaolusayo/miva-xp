'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ExamSummaryPanel } from '@/components/reports/exam-summary-panel';
import { CentreAttendancePanel } from '@/components/reports/centre-attendance-panel';
import { CentreUtilisationPanel } from '@/components/reports/centre-utilisation-panel';
import { UniqueStudentsPanel } from '@/components/reports/unique-students-panel';
import { ExportJobsPanel } from '@/components/reports/export-jobs-panel';

const tabs = [
  { id: 'exam-summary', label: 'Examination summary', component: ExamSummaryPanel },
  { id: 'centre-attendance', label: 'Centre attendance', component: CentreAttendancePanel },
  { id: 'centre-utilisation', label: 'Centre utilisation', component: CentreUtilisationPanel },
  { id: 'unique-students', label: 'Unique students', component: UniqueStudentsPanel },
] as const;

/** Reports & exports page — tabbed live reports plus async CSV/XLSX exports. */
export function ReportTabs() {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('exam-summary');
  const ActivePanel = tabs.find((t) => t.id === tab)!.component;

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-xl font-bold text-foreground">Reports & exports</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Live report data, plus on-demand CSV/XLSX exports. Exports are generated asynchronously and appear in the
          table below when ready (retained for 24 hours).
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-px">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'px-4 py-2.5 text-sm font-medium rounded-t-lg transition-colors border-b-2 -mb-px',
              tab === t.id
                ? 'text-primary border-primary'
                : 'text-muted-foreground border-transparent hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ActivePanel />

      <section>
        <h2 className="text-base font-semibold text-foreground mb-4">Exports</h2>
        <ExportJobsPanel />
      </section>
    </div>
  );
}
