import { Injectable } from '@nestjs/common';
import { GeocodeQuery, GeocodeResult, GeocodingProvider } from '../geocoding.provider';

/**
 * Default provider — deliberately does no network lookup. Centres are still
 * fully usable without coordinates (declared capacity, credentials, and
 * examination assignment don't depend on them); an admin can always enter
 * latitude/longitude by hand via the Centre detail screen. Swap
 * GEOCODING_PROVIDER=nominatim in .env once real address lookups are wanted.
 */
@Injectable()
export class ManualGeocodingProvider implements GeocodingProvider {
  async geocode(_query: GeocodeQuery): Promise<GeocodeResult | null> {
    return null;
  }
}
