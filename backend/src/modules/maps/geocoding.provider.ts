export interface GeocodeQuery {
  address: string;
  city: string;
  state: string;
}

export interface GeocodeResult {
  latitude: number;
  longitude: number;
}

/**
 * Provider abstraction (spec section 6) — the geocoding backend is
 * swappable per environment without touching call sites. See MapsModule's
 * factory for how GEOCODING_PROVIDER selects an implementation.
 */
export interface GeocodingProvider {
  geocode(query: GeocodeQuery): Promise<GeocodeResult | null>;
}
