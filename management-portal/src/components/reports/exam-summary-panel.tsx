'use client';

import { useState } from 'react';
import { ReportType } from '@shared/enums';
import { useExams } from '@/hooks/use-exams';
import { useReportExamSummary } from '@/hooks/use-reports';
import { StatCard } from '@/components/stat-card';
import { ExportButton } from '@/components/reports/export-button';

const selectClass =
  'mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export function ExamSummaryPanel() {
  const { data: examsPage } = useExams({ page: 1, pageSize: 100 });
  const [examId, setExamId] = useState('');
  const { data, isLoading } = useReportExamSummary(examId || undefined);
  const exams = examsPage?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="max-w-sm w-full">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="summary-exam">
            Examination
          </label>
          <select id="summary-exam" value={examId} onChange={(e) => setExamId(e.target.value)} className={selectClass}>
            <option value="">Select an examination…</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.code} — {exam.name}
              </option>
            ))}
          </select>
        </div>
        {examId && <ExportButton reportType={ReportType.EXAMINATION_SUMMARY} params={{ examId }} disabled={!data} />}
      </div>

      {!examId && (
        <p className="text-sm text-muted-foreground">
          Per-examination outcome summary: who registered, who started, terminal status breakdown, and score
          performance against the pass mark — broken down by centre.
        </p>
      )}
      {examId && isLoading && <p className="text-sm text-muted-foreground">Loading summary…</p>}
      {!examId && <p className="text-sm text-muted-foreground">Pick an examination to continue.</p>}

      {examId && data && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Registered" value={data.summary.registered} hint="Selections + sessions (derived)" />
            <StatCard label="Started" value={data.summary.started} accent />
            <StatCard label="In progress" value={data.summary.inProgress} />
            <StatCard label="Absent" value={data.summary.absent} />
            <StatCard label="Submitted" value={data.summary.submitted} />
            <StatCard label="Time expired" value={data.summary.timeExpired} />
            <StatCard label="Scored" value={data.performance.scored} />
            <StatCard
              label="Pass rate"
              value={data.performance.passRate === null ? '—' : `${data.performance.passRate}%`}
              hint={`Pass mark ${data.performance.passMark ?? '—'} / ${data.performance.scored} scored`}
            />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-primary text-white">
                <tr className="text-left">
                  {['Centre', 'Registered', 'Started', 'In progress', 'Submitted', 'Time expired', 'Absent'].map((h) => (
                    <th key={h} className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-card">
                {data.byCentre.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-muted-foreground">
                      No centre breakdown yet.
                    </td>
                  </tr>
                )}
                {data.byCentre.map((row) => (
                  <tr key={row.centre?.id ?? 'unknown'} className="border-t border-border">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-foreground">{row.centre?.name ?? 'Unassigned centre'}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{row.centre?.centreId ?? '—'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.registered}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.started}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.inProgress}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.submitted}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.timeExpired}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.absent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
