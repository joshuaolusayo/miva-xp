'use client';

import { useState } from 'react';
import { ReportType } from '@shared/enums';
import { useCentreUtilisation } from '@/hooks/use-reports';
import { StatCard } from '@/components/stat-card';
import { ExportButton } from '@/components/reports/export-button';

const fieldClass =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const filterState = { state: '', city: '', from: '', to: '' };

export function CentreUtilisationPanel() {
  const [filters, setFilters] = useState(filterState);
  const { data, isLoading } = useCentreUtilisation({
    state: filters.state || undefined,
    city: filters.city || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
  });
  const items = data?.items ?? [];

  const exportParams: Record<string, unknown> = {
    ...(filters.state ? { state: filters.state } : {}),
    ...(filters.city ? { city: filters.city } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
  };
  const total = data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="util-state">
            State
          </label>
          <input id="util-state" className={fieldClass} placeholder="All states" value={filters.state} onChange={(e) => setFilters({ ...filters, state: e.target.value })} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="util-city">
            City
          </label>
          <input id="util-city" className={fieldClass} placeholder="All cities" value={filters.city} onChange={(e) => setFilters({ ...filters, city: e.target.value })} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="util-from">
            From
          </label>
          <input id="util-from" type="date" className={fieldClass} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide" htmlFor="util-to">
            To
          </label>
          <input id="util-to" type="date" className={fieldClass} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ExportButton reportType={ReportType.CENTRE_UTILISATION} params={exportParams} disabled={items.length === 0} />
        {items.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Utilisation = peak concurrent devices ÷ declared capacity. Empty window = all-time.
          </p>
        )}
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading utilisation…</p>}

      {data && items.length === 0 && (
        <p className="text-sm text-muted-foreground">No centres match these filters.</p>
      )}

      {items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Centres" value={total} />
            <StatCard label="Total sessions" value={items.reduce((s, r) => s + r.totalSessions, 0)} />
            <StatCard label="Unique students" value={items.reduce((s, r) => s + r.uniqueStudents, 0)} />
            <StatCard
              label="Peak concurrent"
              value={items.reduce((s, r) => Math.max(s, r.peakOnlineDevices), 0)}
              hint="Highest online-device peak across centres"
            />
          </div>

          <div className="rounded-xl border border-border overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-primary text-white">
                <tr className="text-left">
                  {[
                    'Centre',
                    'State',
                    'Capacity',
                    'Devices',
                    'Peak online',
                    'Peak in exam',
                    'Sessions',
                    'Unique students',
                    'Utilisation',
                  ].map((h) => (
                    <th key={h} className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-card">
                {items.map((row) => (
                  <tr key={row.centre.id} className="border-t border-border">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-foreground">{row.centre.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{row.centre.centreId}</p>
                    </td>
                    <td className="px-5 py-3.5">{row.centre.state}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.declaredCapacity}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.registeredDevices}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.peakOnlineDevices}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.peakInExamDevices}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.totalSessions}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">{row.uniqueStudents}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums">
                      {row.utilisationPercent === null ? '—' : `${row.utilisationPercent}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
