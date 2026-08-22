'use client';

import { useMemo, useState } from 'react';
import { MonitorSmartphone, UserRound, UserX } from 'lucide-react';
import { useExamStudentRoster } from '@/hooks/use-monitoring';
import { cn, fmtDateTime } from '@/lib/utils';
import type { StudentRosterRow, StudentRosterStatus } from '@/types/api';

const STATUS_BADGES: Record<StudentRosterStatus, { label: string; className: string }> = {
  IN_PROGRESS: { label: 'Writing now', className: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' },
  SUBMITTED: { label: 'Submitted', className: 'bg-sky-500/15 text-sky-700 border-sky-500/30' },
  TIME_EXPIRED: { label: 'Time expired', className: 'bg-amber-500/15 text-amber-700 border-amber-500/30' },
  DISCONNECTED: { label: 'Disconnected', className: 'bg-rose-500/15 text-rose-700 border-rose-500/30' },
  ABANDONED: { label: 'Abandoned', className: 'bg-rose-500/15 text-rose-700 border-rose-500/30' },
  TERMINATED: { label: 'Terminated', className: 'bg-rose-500/15 text-rose-700 border-rose-500/30' },
  ABSENT: { label: 'Absent', className: 'bg-muted text-muted-foreground border-border' },
};

type StatusFilter = 'ALL' | 'WRITING' | 'SUBMITTED' | 'TIME_EXPIRED' | 'OTHER' | 'ABSENT';

const FILTER_MATCH: Record<Exclude<StatusFilter, 'ALL'>, StudentRosterStatus[]> = {
  WRITING: ['IN_PROGRESS'],
  SUBMITTED: ['SUBMITTED'],
  TIME_EXPIRED: ['TIME_EXPIRED'],
  OTHER: ['DISCONNECTED', 'ABANDONED', 'TERMINATED'],
  ABSENT: ['ABSENT'],
};

function matches(row: StudentRosterRow, statusFilter: StatusFilter, centreId: string): boolean {
  if (centreId && row.centre?.id !== centreId) return false;
  if (statusFilter !== 'ALL' && !FILTER_MATCH[statusFilter].includes(row.status)) return false;
  return true;
}

/**
 * Person-level attendance roster for one examination — who is writing right
 * now, who finished, who never showed up. One live query; the status/centre
 * chips filter client-side so switching views stays instant between polls.
 */
export function StudentRosterTable({ examId }: { examId: string }) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [centreId, setCentreId] = useState('');
  const { data, isLoading } = useExamStudentRoster(examId);

  const centres = useMemo(() => {
    const seen = new Map<string, { id: string; centreId: string; name: string }>();
    for (const row of data?.items ?? []) if (row.centre) seen.set(row.centre.id, row.centre);
    return [...seen.values()];
  }, [data]);

  const counts = data?.counts;
  const items = (data?.items ?? []).filter((row) => matches(row, statusFilter, centreId));

  const chips: { id: StatusFilter; label: string; count?: number }[] = [
    { id: 'ALL', label: 'All', count: counts?.total },
    { id: 'WRITING', label: 'Writing now', count: counts?.writingNow },
    { id: 'SUBMITTED', label: 'Submitted', count: counts?.submitted },
    { id: 'TIME_EXPIRED', label: 'Time expired', count: counts?.timeExpired },
    { id: 'OTHER', label: 'Other terminal', count: counts?.otherTerminal },
    { id: 'ABSENT', label: 'Absent', count: counts?.absent },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <button
            key={chip.id}
            onClick={() => setStatusFilter(chip.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              statusFilter === chip.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {chip.label}
            <span className={cn('tabular-nums', statusFilter === chip.id ? 'text-primary-foreground/80' : 'text-muted-foreground/70')}>
              {chip.count ?? '—'}
            </span>
          </button>
        ))}
        {centres.length > 1 && (
          <select
            value={centreId}
            onChange={(e) => setCentreId(e.target.value)}
            aria-label="Filter by centre"
            className="ml-auto h-8 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">All centres</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="rounded-xl border border-border overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-primary text-white">
            <tr className="text-left">
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Student</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Status</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Device</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Ends / Ended</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                  Loading students…
                </td>
              </tr>
            )}
            {!isLoading && items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                  No students match this filter.
                </td>
              </tr>
            )}
            {items.map((row) => {
              const badge = STATUS_BADGES[row.status];
              return (
                <tr key={row.student.id} className="border-t border-border">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-foreground inline-flex items-center gap-1.5">
                      {row.status === 'ABSENT' ? (
                        <UserX className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <UserRound className="h-3.5 w-3.5 text-primary" />
                      )}
                      {row.student.name}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{row.student.studentIdentifier}</p>
                  </td>
                  <td className="px-5 py-3.5 text-muted-foreground">
                    {row.centre ? row.centre.name : <span className="italic">Remote (home write)</span>}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={cn('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', badge.className)}>
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                    {row.deviceIdentifier ? (
                      <span className="inline-flex items-center gap-1">
                        <MonitorSmartphone className="h-3 w-3" />
                        {row.deviceIdentifier.slice(0, 8)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">
                    {row.startedAt ? fmtDateTime(row.startedAt) : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">
                    {(row.status === 'SUBMITTED' || row.status === 'TIME_EXPIRED') && row.endedAt
                      ? fmtDateTime(row.endedAt)
                      : row.expectedEndAt
                        ? fmtDateTime(row.expectedEndAt)
                        : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
