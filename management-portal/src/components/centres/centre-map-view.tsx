'use client';

import dynamic from 'next/dynamic';
import { useCentres } from '@/hooks/use-centres';
import type { Centre } from '@/types/api';
import { CentreMapLegend } from './centre-map-legend';
import { MissingCoordinatesList } from './missing-coordinates-list';

// Leaflet touches `window` at import time — must never run during SSR/prerendering.
const CentreMap = dynamic(() => import('@/components/centres/centre-map').then((m) => m.CentreMap), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">Loading map…</div>
  ),
});

function hasCoordinates(c: Centre): c is Centre & { latitude: number; longitude: number } {
  return c.latitude != null && c.longitude != null;
}

/** Centre map page — loads centres and renders the Leaflet map + legend + missing-coordinates list. */
export function CentreMapView() {
  // MVP scale: one page of up to 100 centres (backend's max pageSize) — real
  // pagination/clustering can be added once centre counts exceed that.
  const { data, isLoading } = useCentres({ page: 1, pageSize: 100 });

  const withCoords = (data?.items ?? []).filter(hasCoordinates).map((c) => ({
    ...c,
    latitude: Number(c.latitude),
    longitude: Number(c.longitude),
  }));
  const withoutCoords = (data?.items ?? []).filter((c) => !hasCoordinates(c));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Centre map</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {withCoords.length} of {data?.total ?? 0} centre(s) have coordinates set.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <div className="lg:col-span-3 rounded-xl border border-border overflow-hidden shadow-card h-[560px]">
          {isLoading ? (
            <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">Loading…</div>
          ) : (
            <CentreMap centres={withCoords} />
          )}
        </div>

        <div className="space-y-4">
          <CentreMapLegend />
          <MissingCoordinatesList centres={withoutCoords} />
        </div>
      </div>
    </div>
  );
}
