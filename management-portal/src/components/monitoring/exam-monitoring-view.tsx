'use client';

import { MonitorSmartphone, UserCheck, UserX } from 'lucide-react';
import { StatCard } from '@/components/stat-card';
import { useExamMonitoring } from '@/hooks/use-monitoring';
import { fmtDateTime } from '@/lib/utils';
import type { LiveSession } from '@/types/api';

const EXAM_STATUS_VARIANT: Record<string, string> = {
  LIVE: 'bg-emerald-500',
  PAUSED: 'bg-amber-500',
};

function SessionTable({ sessions }: { sessions: LiveSession[] }) {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Student</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Device</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Ends</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {sessions.length === 0 && (
            <tr>
              <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                No live sessions for this examination right now.
              </td>
            </tr>
          )}
          {sessions.map((s) => (
            <tr key={s.id} className="border-t border-border">
              <td className="px-5 py-3.5">
                <p className="font-medium text-foreground">{s.student.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{s.student.studentIdentifier}</p>
              </td>
              <td className="px-5 py-3.5 text-muted-foreground">{s.centre?.name ?? '—'}</td>
              <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">{s.deviceIdentifier ?? '—'}</td>
              <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{fmtDateTime(s.startedAt)}</td>
              <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{fmtDateTime(s.expectedEndAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Full per-examination live monitoring drill-down (spec sections 39-40). */
export function ExamMonitoringView({ examId }: { examId: string }) {
  const { data, isLoading, isError, refetch, isRefetching } = useExamMonitoring(examId);

  if (isLoading) return <div className="text-sm text-muted-foreground">Loading monitoring data…</div>;

  if (isError || !data) {
    return (
      <div className="max-w-md mx-auto text-center space-y-3 py-16">
        <p className="text-sm text-foreground font-medium">Could not load monitoring data.</p>
        <button
          className="text-xs text-accent underline underline-offset-2"
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          Retry
        </button>
      </div>
    );
  }

  const { exam, attendance, devices } = data;
  const statusDot = EXAM_STATUS_VARIANT[exam.status] ?? 'bg-muted';

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <span className={`h-2 w-2 rounded-full ${statusDot}`} />
          <h1 className="text-xl font-bold text-foreground">{exam.name}</h1>
          <span className="text-sm text-muted-foreground">{exam.code}</span>
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          {fmtDateTime(exam.scheduledStartAt)} → {fmtDateTime(exam.scheduledEndAt)} · {exam.availabilityMode.replace('_', ' ')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered" value={attendance.registered} icon={UserCheck} hint="Selections + sessions (derived)" />
        <StatCard label="Started" value={attendance.started} icon={UserCheck} accent hint={`${attendance.absent} absent`} />
        <StatCard label="In progress" value={attendance.inProgress} icon={UserCheck} />
        <StatCard label="Devices available" value={devices.available} icon={MonitorSmartphone} hint={`${devices.onlineDevices} online · ${devices.devicesInUse} in use`} />
      </div>

      <div>
        <h2 className="text-base font-semibold text-foreground mb-3">Attendance by centre</h2>
        <div className="rounded-xl border border-border overflow-hidden shadow-card">
          <table className="w-full text-sm">
            <thead className="bg-primary text-white">
              <tr className="text-left">
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Registered</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">In progress</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Submitted</th>
                <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Absent</th>
              </tr>
            </thead>
            <tbody className="bg-card">
              {attendance.byCentre.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                    No sessions at any centre yet.
                  </td>
                </tr>
              )}
              {attendance.byCentre.map((row) => (
                <tr key={row.centre?.id ?? row.centre?.centreId ?? 'unknown'} className="border-t border-border">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-foreground">{row.centre?.name ?? 'Remote (home write)'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{row.centre?.centreId ?? 'Students writing from home'}</p>
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{row.registered}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{row.started}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{row.inProgress}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{row.submitted}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <UserX className="h-3.5 w-3.5 text-muted-foreground" />
                      {row.absent}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="text-base font-semibold text-foreground mb-3">Live sessions</h2>
        <SessionTable sessions={data.liveSessions} />
      </div>
    </div>
  );
}
