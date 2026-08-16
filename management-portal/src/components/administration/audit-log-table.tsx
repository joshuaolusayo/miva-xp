'use client';

import { useAuditLogs } from '@/hooks/use-audit-logs';
import { fmtDateTime } from '@/lib/utils';

/** Audit log page — immutable record of every mutating administrative request. */
export function AuditLogTable() {
  const { data, isLoading } = useAuditLogs();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Audit Log</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {data?.total ?? 0} recorded event(s). Every mutating administrative request is logged automatically and cannot be
          edited or deleted.
        </p>
      </div>

      <div className="rounded-xl border border-border overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-primary text-white">
            <tr className="text-left">
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">When</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Actor</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Action</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Entity</th>
              <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">IP address</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            )}
            {!isLoading && (data?.items.length ?? 0) === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                  No activity recorded yet.
                </td>
              </tr>
            )}
            {data?.items.map((log) => (
              <tr key={log.id} className="border-t border-border transition-colors hover:bg-secondary/60">
                <td className="px-5 py-4 text-muted-foreground whitespace-nowrap">{fmtDateTime(log.createdAt)}</td>
                <td className="px-5 py-4">{log.actor?.name ?? <span className="text-muted-foreground">System</span>}</td>
                <td className="px-5 py-4 font-mono text-xs">{log.action}</td>
                <td className="px-5 py-4 text-muted-foreground">
                  {log.entityType}
                  {log.entityId ? ` · ${log.entityId.slice(0, 8)}…` : ''}
                </td>
                <td className="px-5 py-4 text-muted-foreground">{log.ipAddress ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
