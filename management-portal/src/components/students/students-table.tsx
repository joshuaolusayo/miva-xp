'use client';

import { KeyRound, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmtDateTime } from '@/lib/utils';
import type { Student } from '@/types/api';

interface StudentsTableProps {
  items?: Student[];
  isLoading: boolean;
  isFetching: boolean;
  resetPending: boolean;
  onResetCredentials: (student: Student) => void;
  onReassign: (student: Student) => void;
}

export function StudentsTable({ items, isLoading, isFetching, resetPending, onResetCredentials, onReassign }: StudentsTableProps) {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Matric</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Name</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Status</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Created</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Actions</th>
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
          {items?.map((s) => (
            <tr key={s.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4 font-mono text-foreground">{s.studentIdentifier}</td>
              <td className="px-5 py-4">
                <p className="font-medium text-foreground">{s.name}</p>
                {s.email && <p className="text-xs text-muted-foreground mt-0.5">{s.email}</p>}
              </td>
              <td className="px-5 py-4">
                <Badge variant={s.status === 'ACTIVE' ? 'success' : 'destructive'}>{s.status}</Badge>
                {s.mustChangePassword && <p className="text-[11px] text-muted-foreground mt-1">temp password</p>}
              </td>
              <td className="px-5 py-4 text-muted-foreground">{fmtDateTime(s.createdAt)}</td>
              <td className="px-5 py-4">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onResetCredentials(s)}
                    disabled={resetPending}
                    title="Reset password"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => onReassign(s)} title="Reassign centre">
                    <MapPin className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
          {isFetching && !isLoading && (
            <tr>
              <td colSpan={5} className="px-5 py-3 text-center text-xs text-muted-foreground">
                Refreshing…
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
