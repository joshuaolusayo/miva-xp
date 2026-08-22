'use client';

import { useState } from 'react';
import { MonitorSmartphone, UserCheck, UserX } from 'lucide-react';
import { StatCard } from '@/components/stat-card';
import { useExams } from '@/hooks/use-exams';
import { useExamAttendance } from '@/hooks/use-monitoring';
import { StudentRosterTable } from './student-roster-table';

/** Attendance broken down by examination (spec section 3.7/32). */
export function ExamAttendanceSection() {
  const { data: examsPage } = useExams({ page: 1, pageSize: 100 });
  const [examId, setExamId] = useState('');
  const { data, isLoading } = useExamAttendance(examId || undefined);
  const exams = examsPage?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="max-w-sm w-full">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="attendance-exam">
            Examination
          </label>
          <select
            id="attendance-exam"
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option value="">Select an examination…</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.code} — {exam.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!examId && (
        <p className="text-sm text-muted-foreground">
          Attendance is derived from live exam sessions (spec section 3.7/32) — pick an examination to see who
          started, who is still writing, and who hasn&apos;t shown up, broken down by centre.
        </p>
      )}

      {examId && isLoading && <p className="text-sm text-muted-foreground">Loading attendance…</p>}

      {examId && data && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Registered" value={data.registered} icon={UserCheck} hint="Selections + sessions (derived)" />
            <StatCard label="Started" value={data.started} icon={UserCheck} accent />
            <StatCard label="In progress" value={data.inProgress} icon={MonitorSmartphone} />
            <StatCard label="Absent" value={data.absent} icon={UserX} />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-primary text-white">
                <tr className="text-left">
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Registered</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Started</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">In progress</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Submitted</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Time expired</th>
                  <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Absent</th>
                </tr>
              </thead>
              <tbody className="bg-card">
                {data.byCentre.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-muted-foreground">
                      No attendance data for this examination yet.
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

        <div className="mt-8">
          <h3 className="text-sm font-semibold text-foreground mb-1">Students</h3>
          <p className="text-xs text-muted-foreground mb-4">
            Every registered candidate for this examination — writing now, finished, or absent.
          </p>
          <StudentRosterTable examId={examId} />
        </div>
      </>
      )}
    </div>
  );
}
