'use client';

import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateExamPeriod, useUpdateExamPeriod } from '@/hooks/use-exam-periods';
import { ApiError } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/utils';
import type { ExamPeriod } from '@/types/api';

const schema = z
  .object({
    name: z.string().min(3, 'At least 3 characters'),
    startsAt: z.string().min(1, 'Required'),
    endsAt: z.string().min(1, 'Required'),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), {
    message: 'Must be after the period start',
    path: ['endsAt'],
  });

type FormValues = z.infer<typeof schema>;

function toLocalInput(iso: string): string {
  return new Date(iso).toISOString().slice(0, 16);
}

/**
 * Create/edit an exam period (name + window). The window alone drives whether
 * the period is "current" (student-selectable) — no extra status field.
 */
export function ExamPeriodDialog({
  period,
  onClose,
}: {
  period?: ExamPeriod;
  onClose: () => void;
}) {
  const createPeriod = useCreateExamPeriod();
  const updatePeriod = useUpdateExamPeriod();
  const isEdit = Boolean(period);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: useMemo(
      () =>
        period
          ? { name: period.name, startsAt: toLocalInput(period.startsAt), endsAt: toLocalInput(period.endsAt) }
          : undefined,
      [period],
    ),
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onSubmit(values: FormValues) {
    setError(null);
    try {
      if (isEdit && period) {
        await updatePeriod.mutateAsync({ id: period.id, data: values });
        toast.success('Exam period updated.');
      } else {
        await createPeriod.mutateAsync(values);
        toast.success('Exam period created.');
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save this exam period.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-background border border-border shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-bold text-foreground">{isEdit ? 'Edit exam period' : 'Create exam period'}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEdit && period ? fmtDateTime(period.startsAt) + ' → ' + fmtDateTime(period.endsAt) : 'Students pick ONE writing centre per period.'}
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 px-5 py-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="periodName">Name</Label>
            <Input id="periodName" placeholder="e.g. 2026 Second Semester" {...register('name')} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="periodStart">Starts</Label>
            <Input id="periodStart" type="datetime-local" {...register('startsAt')} />
            {errors.startsAt && <p className="text-xs text-destructive">{errors.startsAt.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="periodEnd">Ends</Label>
            <Input id="periodEnd" type="datetime-local" {...register('endsAt')} />
            {errors.endsAt && <p className="text-xs text-destructive">{errors.endsAt.message}</p>}
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isEdit ? 'Save changes' : 'Create period'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
