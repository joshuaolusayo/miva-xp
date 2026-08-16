'use client';

import { useState } from 'react';
import { ReportType } from '@shared/enums';
import { useExams } from '@/hooks/use-exams';
import { useCentreMonitoringList } from '@/hooks/use-monitoring';
import { useUniqueStudents } from '@/hooks/use-reports';
import { StatCard } from '@/components/stat-card';
import { ExportButton } from '@/components/reports/export-button';

const fieldClass =
  'mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

type By = 'exam' | 'centre' | 'state' | 'date';

export function UniqueStudentsPanel() {
  const { data: examsPage } = useExams({ page: 1, pageSize: 100 });
  const { data: centresPage } = useCentreMonitoringList();
  const [by, setBy] = useState<By>('exam');
  const [examId, setExamId] = useState('');
  const [centreId, setCentreId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const params = {
    by,
    examId: by === 'exam' ? examId || undefined : undefined,
    centreId: by === 'centre' ? centreId || undefined : undefined,
    from: from || undefined,
    to: to || undefined,
  };
  const { data, isLoading } = useUniqueStudents(params);
  const items = data?.items ?? [];

  const exportParams: Record<string, unknown> = {
    by,
    ...(examId && by === 'exam' ? { examId } : {}),
    ...(centreId && by === 'centre' ? { centreId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="unique-by">
            Group by
          </label>
          <select
            id="unique-by"
            value={by}
            onChange={(e) => {
              setBy(e.target.value as By);
              setExamId('');
              setCentreId('');
            }}
            className={fieldClass}
          >
            <option value="exam">Examination</option>
            <option value="centre">Centre</option>
            <option value="state">State</option>
            <option value="date">Date</option>
          </select>
        </div>
        {by === 'exam' && (
          <div className="lg:col-span-3">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="unique-exam">
              Examination
            </label>
            <select id="unique-exam" value={examId} onChange={(e) => setExamId(e.target.value)} className={fieldClass}>
              <option value="">All examinations</option>
              {(examsPage?.items ?? []).map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.code} — {exam.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {by === 'centre' && (
          <div className="lg:col-span-3">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="unique-centre">
              Centre
            </label>
            <select id="unique-centre" value={centreId} onChange={(e) => setCentreId(e.target.value)} className={fieldClass}>
              <option value="">All centres</option>
              {(centresPage?.items ?? []).map((row) => (
                <option key={row.centre.id} value={row.centre.id}>
                  {row.centre.centreId} — {row.centre.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="unique-from">
            From
          </label>
          <input id="unique-from" type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="unique-to">
            To
          </label>
          <input id="unique-to" type="date" className={fieldClass} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ExportButton reportType={ReportType.UNIQUE_STUDENTS} params={exportParams} disabled={items.length === 0} />
        <p className="text-xs text-muted-foreground">Counts distinct student IDs, not attendance rows.</p>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {data && items.length === 0 && <p className="text-sm text-muted-foreground">No students matched these filters.</p>}

      {items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Groups" value={items.length} />
            <StatCard label="Unique students" value={items.reduce((s, r) => s + r.uniqueStudents, 0)} accent />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-primary text-white">
                <tr className="text-left">
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">{by}</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Unique students</th>
                </tr>
              </thead>
              <tbody className="bg-card">
                {items.map((row) => (
                  <tr key={row.key} className="border-t border-border">
                    <td className="px-5 py-3.5 font-medium text-foreground">{row.label}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.uniqueStudents}</td>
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
