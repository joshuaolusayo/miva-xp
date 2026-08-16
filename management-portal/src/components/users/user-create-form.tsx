'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { UserRole } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { useCreateUser } from '@/hooks/use-users';
import { ApiError } from '@/lib/api-client';

const schema = z.object({
  name: z.string().min(1, 'Required'),
  email: z.string().email('Enter a valid email'),
  role: z.enum([UserRole.PLATFORM_ADMIN, UserRole.CENTRE_ADMIN]),
});
type FormValues = z.infer<typeof schema>;

export function UserCreateForm({
  onCreated,
  onClose,
}: {
  onCreated: (result: { email: string; temporaryPassword: string }) => void;
  onClose: () => void;
}) {
  const createUser = useCreateUser();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { role: UserRole.PLATFORM_ADMIN } });

  async function onSubmit(values: FormValues) {
    try {
      const { temporaryPassword } = await createUser.mutateAsync(values);
      onCreated({ email: values.email, temporaryPassword });
      reset();
      onClose();
      toast.success('Administrator account created.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create this account.');
    }
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-3 gap-4 items-end" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" {...register('name')} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" {...register('email')} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role">Role</Label>
            <select
              id="role"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              {...register('role')}
            >
              <option value={UserRole.PLATFORM_ADMIN}>Platform Admin</option>
              <option value={UserRole.CENTRE_ADMIN}>Centre Admin</option>
            </select>
          </div>
          <div className="col-span-3">
            <Button type="submit" disabled={isSubmitting}>
              Create account
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
