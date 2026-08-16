'use client';

function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
      <span className="text-muted-foreground">{label}</span>
    </div>
  );
}

export function CentreMapLegend() {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Legend</p>
      <div className="space-y-2 text-sm">
        <LegendRow color="#22c55e" label="Active" />
        <LegendRow color="#f59e0b" label="Pending" />
        <LegendRow color="#ef4444" label="Suspended" />
        <LegendRow color="#94a3b8" label="Inactive" />
      </div>
    </div>
  );
}
