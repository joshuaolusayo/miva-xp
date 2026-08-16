import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CentreFormValues } from '@/lib/schemas/centre';

export function CentreFormFields({
  register,
  errors,
}: {
  register: UseFormRegister<CentreFormValues>;
  errors: FieldErrors<CentreFormValues>;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="name">Centre name</Label>
          <Input id="name" {...register('name')} />
          {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="organisationName">Organisation name (optional)</Label>
          <Input id="organisationName" {...register('organisationName')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="state">State</Label>
          <Input id="state" placeholder="e.g. Lagos" {...register('state')} />
          {errors.state && <p className="text-xs text-destructive">{errors.state.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="city">City</Label>
          <Input id="city" {...register('city')} />
          {errors.city && <p className="text-xs text-destructive">{errors.city.message}</p>}
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="address">Full address</Label>
          <Input id="address" {...register('address')} />
          {errors.address && <p className="text-xs text-destructive">{errors.address.message}</p>}
        </div>
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="contactName">Contact person</Label>
          <Input id="contactName" {...register('contactName')} />
          {errors.contactName && <p className="text-xs text-destructive">{errors.contactName.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contactPhone">Contact phone</Label>
          <Input id="contactPhone" {...register('contactPhone')} />
          {errors.contactPhone && <p className="text-xs text-destructive">{errors.contactPhone.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contactEmail">Contact email</Label>
          <Input id="contactEmail" type="email" {...register('contactEmail')} />
          {errors.contactEmail && <p className="text-xs text-destructive">{errors.contactEmail.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="declaredCapacity">Declared capacity</Label>
          <Input id="declaredCapacity" type="number" min={1} {...register('declaredCapacity')} />
          {errors.declaredCapacity && <p className="text-xs text-destructive">{errors.declaredCapacity.message}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="maxConcurrentDevices">Max concurrent devices</Label>
          <Input id="maxConcurrentDevices" type="number" min={1} {...register('maxConcurrentDevices')} />
          {errors.maxConcurrentDevices && (
            <p className="text-xs text-destructive">{errors.maxConcurrentDevices.message}</p>
          )}
        </div>
      </div>

      <div className="pt-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
          Location (optional — can also be filled in later from the Map)
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="latitude">Latitude</Label>
            <Input id="latitude" placeholder="e.g. 6.601800" {...register('latitude')} />
            {errors.latitude && <p className="text-xs text-destructive">{errors.latitude.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="longitude">Longitude</Label>
            <Input id="longitude" placeholder="e.g. 3.351500" {...register('longitude')} />
            {errors.longitude && <p className="text-xs text-destructive">{errors.longitude.message}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
