import { z } from 'zod';

/** Shared between the "onboard a centre" and "edit centre" forms — keep both in sync. */
export const centreFormSchema = z
  .object({
    name: z.string().min(1, 'Required'),
    organisationName: z.string().optional(),
    state: z.string().min(1, 'Required'),
    city: z.string().min(1, 'Required'),
    address: z.string().min(1, 'Required'),
    contactName: z.string().min(1, 'Required'),
    contactPhone: z.string().min(1, 'Required'),
    contactEmail: z.string().email('Enter a valid email'),
    declaredCapacity: z.coerce.number().int().min(1, 'Must be at least 1'),
    maxConcurrentDevices: z.coerce.number().int().min(1, 'Must be at least 1'),
    // Kept as raw strings (not z.coerce.number()) — an empty string coerces to
    // 0 under z.coerce.number(), which would silently pass -90..90/-180..180
    // range checks instead of being treated as "not provided". Parsed to a
    // number-or-undefined at submit time instead — see toLatLng() below.
    latitude: z.string().optional(),
    longitude: z.string().optional(),
  })
  .refine((v) => v.maxConcurrentDevices <= v.declaredCapacity, {
    message: 'Cannot exceed declared capacity',
    path: ['maxConcurrentDevices'],
  })
  .refine((v) => !v.latitude || (Number(v.latitude) >= -90 && Number(v.latitude) <= 90 && !Number.isNaN(Number(v.latitude))), {
    message: 'Must be between -90 and 90',
    path: ['latitude'],
  })
  .refine(
    (v) => !v.longitude || (Number(v.longitude) >= -180 && Number(v.longitude) <= 180 && !Number.isNaN(Number(v.longitude))),
    { message: 'Must be between -180 and 180', path: ['longitude'] },
  );

export type CentreFormValues = z.infer<typeof centreFormSchema>;

/** Converts the form's raw lat/lng strings to numbers-or-undefined for the API payload. */
export function toLatLng(values: Pick<CentreFormValues, 'latitude' | 'longitude'>): {
  latitude?: number;
  longitude?: number;
} {
  return {
    latitude: values.latitude ? Number(values.latitude) : undefined,
    longitude: values.longitude ? Number(values.longitude) : undefined,
  };
}
