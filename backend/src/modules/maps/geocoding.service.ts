import { Inject, Injectable } from '@nestjs/common';
import { GeocodeQuery, GeocodeResult, GeocodingProvider } from './geocoding.provider';

export const GEOCODING_PROVIDER = 'GEOCODING_PROVIDER';

@Injectable()
export class GeocodingService {
  constructor(@Inject(GEOCODING_PROVIDER) private readonly provider: GeocodingProvider) {}

  geocode(query: GeocodeQuery): Promise<GeocodeResult | null> {
    return this.provider.geocode(query);
  }
}
