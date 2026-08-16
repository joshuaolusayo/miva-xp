'use client';

import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Loader2, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CentreFormFields } from '@/components/centres/centre-form-fields';
import { centreFormSchema, toLatLng, type CentreFormValues } from '@/lib/schemas/centre';
import { useGeocodeCentre, useUpdateCentre } from '@/hooks/use-centres';
import { ApiError } from '@/lib/api-client';
import type { Centre } from '@/types/api';

/** The editable "Centre details" form card — split out of the centre detail page so that page stays focused on layout/orchestration. */
export function CentreDetailsForm({ centre }: { centre: Centre }) {
  const updateCentre = useUpdateCentre(centre.id);
  const geocode = useGeocodeCentre();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CentreFormValues>({ resolver: zodResolver(centreFormSchema) });

  // Reset the form once per centre id, not on every re-render where `centre`
  // gets a new object reference (e.g. a background refetch after suspend/
  // activate, or react-query's window-focus refetch) — otherwise any
  // unsaved edits in progress get silently discarded out from under the user.
  const resetForId = useRef<string | null>(null);
  useEffect(() => {
    if (resetForId.current === centre.id) return;
    resetForId.current = centre.id;
    reset({
      name: centre.name,
      organisationName: centre.organisationName ?? '',
      state: centre.state,
      city: centre.city,
      address: centre.address,
      contactName: centre.contactName,
      contactPhone: centre.contactPhone,
      contactEmail: centre.contactEmail,
      declaredCapacity: centre.declaredCapacity,
      maxConcurrentDevices: centre.maxConcurrentDevices,
      latitude: centre.latitude != null ? String(centre.latitude) : '',
      longitude: centre.longitude != null ? String(centre.longitude) : '',
    });
  }, [centre, reset]);

  async function onSubmit(values: CentreFormValues) {
    try {
      const { latitude, longitude, ...rest } = values;
      await updateCentre.mutateAsync({ ...rest, ...toLatLng({ latitude, longitude }) });
      toast.success('Centre details saved.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save changes.');
    }
  }

  async function handleGeocode() {
    try {
      const updated = await geocode.mutateAsync(centre.id);
      reset((prev) => ({
        ...prev,
        latitude: updated.latitude != null ? String(updated.latitude) : '',
        longitude: updated.longitude != null ? String(updated.longitude) : '',
      }));
      toast.success('Coordinates resolved from the centre address.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not resolve coordinates automatically.');
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Centre details</CardTitle>
        <CardDescription>Update contact information, capacity, and location.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <CentreFormFields register={register} errors={errors} />
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={isSubmitting || !isDirty}>
              Save changes
            </Button>
            <Button type="button" variant="outline" onClick={handleGeocode} disabled={geocode.isPending}>
              {geocode.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              Auto-resolve coordinates from address
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
