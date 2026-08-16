import { Module } from '@nestjs/common';
import { GEOCODING_PROVIDER, GeocodingService } from './geocoding.service';
import { ManualGeocodingProvider } from './providers/manual-geocoding.provider';
import { NominatimGeocodingProvider } from './providers/nominatim-geocoding.provider';

/**
 * Provider selection is a plain env switch (spec section 6: swappable
 * provider abstraction) — defaults to 'manual' (no network calls) so the
 * platform works fully offline/air-gapped out of the box. Set
 * GEOCODING_PROVIDER=nominatim in .env to enable free OSM-based lookups.
 */
@Module({
  providers: [
    {
      provide: GEOCODING_PROVIDER,
      useFactory: () => {
        const provider = (process.env.GEOCODING_PROVIDER ?? 'manual').toLowerCase();
        if (provider === 'nominatim') return new NominatimGeocodingProvider();
        return new ManualGeocodingProvider();
      },
    },
    GeocodingService,
  ],
  exports: [GeocodingService],
})
export class MapsModule {}
