'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CentreFormFields } from '@/components/centres/centre-form-fields';
import { centreFormSchema, toLatLng, type CentreFormValues } from '@/lib/schemas/centre';
import { useCreateCentre } from '@/hooks/use-centres';
import { ApiError } from '@/lib/api-client';

export function NewCentreForm() {
  const router = useRouter();
  const createCentre = useCreateCentre();
  const [result, setResult] = useState<{ centreId: string; temporaryPassword: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CentreFormValues>({ resolver: zodResolver(centreFormSchema) });

  async function onSubmit(values: CentreFormValues) {
    try {
      const { latitude, longitude, ...rest } = values;
      const { centre, temporaryPassword } = await createCentre.mutateAsync({ ...rest, ...toLatLng({ latitude, longitude }) });
      setResult({ centreId: centre.centreId, temporaryPassword });
      toast.success('Centre onboarded successfully.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the centre.');
    }
  }

  if (result) {
    return (
      <div className="max-w-lg mx-auto mt-10">
        <Card>
          <CardHeader>
            <CardTitle>Centre onboarded</CardTitle>
            <CardDescription>Share these credentials with the centre administrator securely — this password is shown only once.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-secondary p-4 font-mono text-sm space-y-1">
              <p>
                Centre ID: <strong>{result.centreId}</strong>
              </p>
              <p>
                Temporary password: <strong>{result.temporaryPassword}</strong>
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => router.push('/centres')}>Back to centres</Button>
              <Button variant="outline" onClick={() => setResult(null)}>
                Onboard another
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <CentreFormFields register={register} errors={errors} />
          <Button type="submit" disabled={isSubmitting}>
            Onboard centre
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
