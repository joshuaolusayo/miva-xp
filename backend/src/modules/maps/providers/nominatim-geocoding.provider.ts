import { Injectable, Logger } from '@nestjs/common';
import { GeocodeQuery, GeocodeResult, GeocodingProvider } from '../geocoding.provider';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

/**
 * Free OpenStreetMap geocoding — no API key required. Nominatim's usage
 * policy (https://operations.osmfoundation.org/policies/nominatim/) caps
 * this at ~1 request/second and requires a descriptive User-Agent, which is
 * fine at CBT-centre onboarding volumes (admin-driven, low frequency — same
 * assumption as Centre ID generation, see CentresService). For
 * higher-volume or SLA-backed geocoding, swap in a Mapbox/Google provider
 * behind this same interface.
 */
@Injectable()
export class NominatimGeocodingProvider implements GeocodingProvider {
  private readonly logger = new Logger(NominatimGeocodingProvider.name);

  async geocode(query: GeocodeQuery): Promise<GeocodeResult | null> {
    const q = `${query.address}, ${query.city}, ${query.state}, Nigeria`;
    const url = `${NOMINATIM_URL}?format=json&limit=1&countrycodes=ng&q=${encodeURIComponent(q)}`;

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'MIVA-CBT-Platform/1.0 (examinations@miva.university)' },
      });
      if (!res.ok) {
        this.logger.warn(`Nominatim returned ${res.status} for query "${q}"`);
        return null;
      }
      const body = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (!body.length) return null;
      const { lat, lon } = body[0];
      return { latitude: Number(lat), longitude: Number(lon) };
    } catch (err) {
      this.logger.warn(`Nominatim lookup failed for "${q}": ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }
}
