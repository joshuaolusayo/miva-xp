'use client';

import { useState } from 'react';
import { useCentreAttendance, useCentreMonitoringList } from '@/hooks/use-monitoring';

/** Attendance broken down by centre (spec section 3.7/32). */
export function CentreAttendanceSection() {
  const { data: centresPage } = useCentreMonitoringList();
  const [centreId, setCentreId] = useState('');
  const { data, isLoading } = useCentreAttendance(centreId || undefined);
  const centres = centresPage?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="max-w-sm w-full">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="attendance-centre">
            Centre
          </label>
          <select
            id="attendance-centre"
            value={centreId}
            onChange={(e) => setCentreId(e.target.value)}
            className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option value="">Select a centre…</option>
            {centres.map((row) => (
              <option key={row.centre.id} value={row.centre.id}>
                {row.centre.centreId} — {row.centre.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {centreId && isLoading && <p className="text-sm text-muted-foreground">Loading attendance…</p>}

      {centreId && data && (
        <div className="rounded-xl border border-border overflow-hidden shadow-card">
          <table className="w-full text-sm">
            <thead className="bg-primary text-white">
              <tr className="text-left">
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Examination</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">In progress</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Submitted</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Time expired</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Other terminal</th>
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
      )}
    </div>
  );
}
