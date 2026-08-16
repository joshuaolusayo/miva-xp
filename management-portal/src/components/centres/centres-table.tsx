'use client';

import Link from 'next/link';
import { CentreStatus } from '@shared/enums';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmtDate } from '@/lib/utils';
import type { Centre } from '@/types/api';

const STATUS_VARIANT: Record<CentreStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  PENDING: 'warning',
  SUSPENDED: 'destructive',
  INACTIVE: 'secondary',
};

interface CentresTableProps {
  items?: Centre[];
  isLoading: boolean;
  pending: { suspend: boolean; activate: boolean };
  onActivate: (id: string) => void;
  onSuspend: (centre: Centre) => void;
}

export function CentresTable({ items, isLoading, pending, onActivate, onSuspend }: CentresTableProps) {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Centre</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Location</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">
              Declared capacity
            </th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Status</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Onboarded</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading && (
            <tr>
              <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && (items?.length ?? 0) === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                No centres yet. Onboard the first one to get started.
              </td>
            </tr>
          )}
          {items?.map((centre) => (
            <tr key={centre.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4">
                <Link href={`/centres/${centre.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                  {centre.name}
                </Link>
                <p className="text-xs text-muted-foreground mt-0.5">{centre.centreId}</p>
              </td>
              <td className="px-5 py-4 text-muted-foreground">
                {centre.city}, {centre.state}
              </td>
              <td className="px-5 py-4 text-right tabular-nums">{centre.declaredCapacity}</td>
              <td className="px-5 py-4">
                <Badge variant={STATUS_VARIANT[centre.status]}>{centre.status}</Badge>
              </td>
              <td className="px-5 py-4 text-muted-foreground">{fmtDate(centre.createdAt)}</td>
              <td className="px-5 py-4 text-right">
                {centre.status === CentreStatus.SUSPENDED ? (
                  <Button size="sm" variant="outline" onClick={() => onActivate(centre.id)} disabled={pending.activate}>
                    Activate
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => onSuspend(centre)} disabled={pending.suspend}>
                    Suspend
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
