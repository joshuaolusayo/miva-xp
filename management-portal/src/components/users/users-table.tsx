'use client';

import { Badge } from '@/components/ui/badge';
import { fmtDateTime } from '@/lib/utils';
import type { PortalUserRecord } from '@/types/api';

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  PLATFORM_ADMIN: 'Platform Admin',
  CENTRE_ADMIN: 'Centre Admin',
};

export function UsersTable({ items, isLoading }: { items?: PortalUserRecord[]; isLoading: boolean }) {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Name</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Email</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Role</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Status</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Last login</th>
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
          {items?.map((u) => (
            <tr key={u.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4 font-medium text-foreground">{u.name}</td>
              <td className="px-5 py-4 text-muted-foreground">{u.email}</td>
              <td className="px-5 py-4">
                <Badge variant="secondary">{ROLE_LABEL[u.role] ?? u.role}</Badge>
              </td>
              <td className="px-5 py-4">
                <Badge variant={u.status === 'ACTIVE' ? 'success' : 'destructive'}>{u.status}</Badge>
              </td>
              <td className="px-5 py-4 text-muted-foreground">{fmtDateTime(u.lastLoginAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
