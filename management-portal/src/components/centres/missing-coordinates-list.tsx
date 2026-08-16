'use client';

import Link from 'next/link';
import { MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Centre } from '@/types/api';

export function MissingCoordinatesList({ centres }: { centres: Centre[] }) {
  if (centres.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-card">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3 flex items-center gap-1.5">
        <MapPin className="h-3.5 w-3.5" /> Missing coordinates
      </p>
      <div className="space-y-2 max-h-[380px] overflow-y-auto">
        {centres.map((c) => (
          <Link
            key={c.id}
            href={`/centres/${c.id}`}
            className="flex items-center justify-between gap-2 text-sm rounded-lg px-2 py-1.5 hover:bg-secondary transition-colors"
          >
            <span className="truncate">
              <span className="text-foreground font-medium">{c.name}</span>
              <span className="text-xs text-muted-foreground block">{c.centreId}</span>
            </span>
            <Badge variant="outline" className="flex-shrink-0">
              Add
            </Badge>
          </Link>
        ))}
      </div>
    </div>
  );
}
