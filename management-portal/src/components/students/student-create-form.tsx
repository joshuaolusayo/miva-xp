'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { useCreateStudent } from '@/hooks/use-students';
import { ApiError } from '@/lib/api-client';

const schema = z.object({
  studentIdentifier: z.string().min(1, 'Required').regex(/^[A-Za-z0-9/._-]+$/, 'Letters, digits, / . _ - only'),
  name: z.string().min(1, 'Required'),
  email: z.string().email('Enter a valid email').optional().or(z.literal('')),
});
type FormValues = z.infer<typeof schema>;

export interface CreatedStudentCredentials {
  studentIdentifier: string;
  temporaryPassword: string;
}

export function StudentCreateForm({
  onCreated,
  onClose,
}: {
  onCreated: (result: CreatedStudentCredentials) => void;
  onClose: () => void;
}) {
  const createStudent = useCreateStudent();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    try {
      const { student, temporaryPassword } = await createStudent.mutateAsync({
        studentIdentifier: values.studentIdentifier,
        name: values.name,
        email: values.email || undefined,
      });
      onCreated({ studentIdentifier: student.studentIdentifier, temporaryPassword });
      reset();
      onClose();
      toast.success('Student account created.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create this student.');
    }
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-3 gap-4 items-end" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="studentIdentifier">Matric Number</Label>
            <Input id="studentIdentifier" placeholder="MIV/2024/001" {...register('studentIdentifier')} />
            {errors.studentIdentifier && <p className="text-xs text-destructive">{errors.studentIdentifier.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input id="name" {...register('name')} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email (optional)</Label>
            <Input id="email" type="email" {...register('email')} />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>
          <div className="col-span-3">
            <Button type="submit" disabled={isSubmitting}>
              Create student
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
