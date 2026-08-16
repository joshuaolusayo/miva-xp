'use client';

import { useState } from 'react';
import { ReportType } from '@shared/enums';
import { useCentreMonitoringList } from '@/hooks/use-monitoring';
import { useReportCentreAttendance } from '@/hooks/use-reports';
import { StatCard } from '@/components/stat-card';
import { ExportButton } from '@/components/reports/export-button';

const selectClass =
  'mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export function CentreAttendancePanel() {
  const { data: centresPage } = useCentreMonitoringList();
  const [centreId, setCentreId] = useState('');
  const { data, isLoading } = useReportCentreAttendance(centreId || undefined);
  const centres = centresPage?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="max-w-sm w-full">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="centre-attendance-centre">
            Centre
          </label>
          <select id="centre-attendance-centre" value={centreId} onChange={(e) => setCentreId(e.target.value)} className={selectClass}>
            <option value="">Select a centre…</option>
            {centres.map((row) => (
              <option key={row.centre.id} value={row.centre.id}>
                {row.centre.centreId} — {row.centre.name}
              </option>
            ))}
          </select>
        </div>
        {centreId && <ExportButton reportType={ReportType.CENTRE_ATTENDANCE} params={{ centreId }} disabled={!data} />}
      </div>

      {!centreId && (
        <p className="text-sm text-muted-foreground">
          Session outcomes for a single centre across every examination it has run — started, in progress,
          submitted, time expired, and other terminal states.
        </p>
      )}
      {centreId && isLoading && <p className="text-sm text-muted-foreground">Loading attendance…</p>}

      {centreId && data && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total sessions" value={data.sessions.total} />
            <StatCard label="In progress" value={data.sessions.inProgress} accent />
            <StatCard label="Submitted" value={data.sessions.submitted} />
            <StatCard label="Time expired" value={data.sessions.timeExpired} />
            <StatCard label="Other terminal" value={data.sessions.otherTerminal} />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-primary text-white">
                <tr className="text-left">
                  {['Examination', 'Started', 'In progress', 'Submitted', 'Time expired', 'Other terminal'].map((h) => (
                    <th key={h} className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-card">
                {data.byExam.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                      No sessions recorded at this centre yet.
                    </td>
                  </tr>
                )}
                {data.byExam.map((row, i) => (
                  <tr key={row.exam?.id ?? i} className="border-t border-border">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-foreground">{row.exam?.name ?? 'Unknown examination'}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{row.exam?.code ?? '—'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.started}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.inProgress}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.submitted}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.timeExpired}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.otherTerminal}</td>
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
