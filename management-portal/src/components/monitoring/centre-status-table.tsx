'use client';

import Link from 'next/link';
import { useCentreMonitoringList } from '@/hooks/use-monitoring';

/** Centre device-status table on the monitoring page. */
export function CentreStatusTable() {
  const { data, isLoading } = useCentreMonitoringList();

  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Capacity</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Online</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">In exam</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Writing now</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Available</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && (data?.items.length ?? 0) === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                No centres to monitor.
              </td>
            </tr>
          )}
          {data?.items.map((row) => (
            <tr key={row.centre.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4">
                <Link
                  href={`/centres/${row.centre.id}`}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {row.centre.name}
                </Link>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {row.centre.centreId} · {row.centre.city}, {row.centre.state}
                </p>
              </td>
              <td className="px-5 py-4 text-right tabular-nums">{row.capacity}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.online}</td>
              <td className="px-5 py-4 text-right tabular-nums">{row.inExam}</td>
              <td className="px-5 py-4 text-right tabular-nums">
                {row.writingNow > 0 ? (
                  <span className="font-semibold text-primary">{row.writingNow}</span>
                ) : (
                  <span className="text-muted-foreground">0</span>
                )}
              </td>
              <td className="px-5 py-4 text-right tabular-nums">
                <span className={row.available > 0 ? 'text-foreground' : 'text-destructive font-semibold'}>
                  {row.available}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
