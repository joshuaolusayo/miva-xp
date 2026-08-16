'use client';

import { Building2 } from 'lucide-react';
import { CentreStatus } from '@shared/enums';

const BREAKDOWN_DOT: Record<CentreStatus, string> = {
  ACTIVE: 'bg-emerald-400',
  PENDING: 'bg-amber-400',
  SUSPENDED: 'bg-red-400',
  INACTIVE: 'bg-white/30',
};

export interface CentreStatusBreakdown {
  status: CentreStatus;
  label: string;
  total: number | undefined;
}

/** Hero KPI card on the dashboard — total registered centres + status breakdown. */
export function RegisteredCentresCard({ total, breakdown }: { total: number | undefined; breakdown: CentreStatusBreakdown[] }) {
  return (
    <div
      className="rounded-2xl p-6 flex flex-col shadow-elevated relative overflow-hidden"
      style={{
        background: 'radial-gradient(130% 100% at 100% 0%, rgba(189,158,127,0.16) 0%, rgba(189,158,127,0) 55%), #082339',
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.14) 0%, transparent 70%)' }}
      />
      <div className="relative flex items-center justify-between">
        <p className="text-white/50 text-xs font-semibold uppercase tracking-widest">Registered Centres</p>
        <div className="h-9 w-9 rounded-xl flex items-center justify-center bg-accent/15 border border-accent/25">
          <Building2 className="h-4 w-4 text-accent" />
        </div>
      </div>
      <p className="relative mt-3 text-4xl font-bold text-white tabular-nums tracking-tight">{total ?? '—'}</p>
      <p className="relative text-xs text-white/40 mt-1">Across all onboarded Nigerian states</p>

      <div className="relative mt-6 pt-5 border-t border-white/10 space-y-3">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-white/30">Status breakdown</p>
        {breakdown.map((b) => (
          <div key={b.status} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-white/70">
              <span className={`h-1.5 w-1.5 rounded-full ${BREAKDOWN_DOT[b.status]}`} />
              {b.label}
            </span>
            <span className="font-semibold text-white tabular-nums">{b.total ?? '—'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
