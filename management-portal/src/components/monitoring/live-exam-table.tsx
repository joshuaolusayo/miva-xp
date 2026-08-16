'use client';

import Link from 'next/link';
import { useLiveExams } from '@/hooks/use-monitoring';
import { fmtDateTime } from '@/lib/utils';

/** Live examination overview table on the monitoring page. */
export function LiveExamTable() {
  const { data, isLoading } = useLiveExams();

  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Examination</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Registered</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">In progress</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Absent</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Centres</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Devices online</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Window</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading && (
            <tr>
              <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && (data?.length ?? 0) === 0 && (
            <tr>
              <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">
                No live examinations right now.
              </td>
            </tr>
          )}
          {data?.map((row) => (
            <tr key={row.exam.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4">
                <Link
                  href={`/examinations/monitoring/${row.exam.id}`}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {row.exam.name}
                </Link>
                <p className="text-xs text-muted-foreground mt-0.5">{row.exam.code}</p>
              </td>
              <td className="px-5 py-4 text-right tabular-nums">{row.registered}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.started}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.inProgress}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.absent}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.activeCentres}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.onlineDevices}</td>
              <td className="px-5 py-4 text-right text-xs text-muted-foreground tabular-nums">
                {fmtDateTime(row.exam.scheduledStartAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
