'use client';

import Link from 'next/link';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CentreStatus } from '@shared/enums';
import { Centre } from '@/types/api';

const STATUS_COLOR: Record<CentreStatus, string> = {
  ACTIVE: '#22c55e',
  PENDING: '#f59e0b',
  SUSPENDED: '#ef4444',
  INACTIVE: '#94a3b8',
};

function statusIcon(status: CentreStatus) {
  const color = STATUS_COLOR[status];
  return L.divIcon({
    className: 'miva-centre-marker',
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;background:${color};border:2.5px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
}

// Roughly centred on Nigeria — a reasonable default before any centre pins exist.
const DEFAULT_CENTER: [number, number] = [9.082, 8.6753];
const DEFAULT_ZOOM = 6;

export function CentreMap({ centres }: { centres: (Centre & { latitude: number; longitude: number })[] }) {
  return (
    <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {centres.map((centre) => (
        <Marker key={centre.id} position={[centre.latitude, centre.longitude]} icon={statusIcon(centre.status)}>
          <Popup>
            <div className="text-sm">
              <p className="font-semibold">{centre.name}</p>
              <p className="text-xs text-muted-foreground font-mono mt-0.5">{centre.centreId}</p>
              <p className="text-xs mt-1">
                {centre.city}, {centre.state} &middot; {centre.status}
              </p>
              <Link href={`/centres/${centre.id}`} className="text-xs text-primary underline mt-1.5 inline-block">
                View centre &rarr;
              </Link>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
