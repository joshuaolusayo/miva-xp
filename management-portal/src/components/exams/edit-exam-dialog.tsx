'use client';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Loader2, X } from 'lucide-react';
import { ExamStatus } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateExam } from '@/hooks/use-exams';
import { useExamPeriods } from '@/hooks/use-exam-periods';
import { ApiError } from '@/lib/api-client';
import { toDatetimeLocal } from '@/lib/utils';
import type { Exam } from '@/types/api';

const optionalInt = z.preprocess(
  (v) => (v === '' || v === undefined || v === null ? undefined : v),
  z.coerce.number().int().min(1).optional(),
);

const schema = z
  .object({
    name: z.string().min(1, 'Required'),
    description: z.string().optional(),
    scheduledStartAt: z.string().min(1, 'Required'),
    scheduledEndAt: z.string().min(1, 'Required'),
    durationSeconds: z.coerce.number().int().min(60, 'At least 60 seconds'),
    maxScore: optionalInt,
    passMark: optionalInt,
    periodId: z.string().optional(),
    bypassCentreClearance: z.boolean().default(false),
  })
  .refine((v) => new Date(v.scheduledEndAt) > new Date(v.scheduledStartAt), {
    message: 'Must be after the start time',
    path: ['scheduledEndAt'],
  });

type FormValues = z.infer<typeof schema>;

/**
 * Inline modal for editing a DRAFT or SCHEDULED exam (spec section 72
 * immutability applies once LIVE). Covers the schedule window, duration,
 * scoring, the exam period and the clearance bypass — everything the
 * detail page's read-only cards show.
 */
export function EditExamDialog({ exam, onClose }: { exam: Exam; onClose: () => void }) {
  const updateExam = useUpdateExam(exam.id);
  const { data: periods } = useExamPeriods();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: exam.name,
      description: exam.description ?? '',
      scheduledStartAt: toDatetimeLocal(exam.scheduledStartAt),
      scheduledEndAt: toDatetimeLocal(exam.scheduledEndAt),
      durationSeconds: exam.durationSeconds,
      maxScore: exam.maxScore ?? undefined,
      passMark: exam.passMark ?? undefined,
      periodId: exam.periodId ?? '',
      bypassCentreClearance: exam.bypassCentreClearance,
    },
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onSubmit(values: FormValues) {
    try {
      await updateExam.mutateAsync({
        name: values.name,
        description: values.description,
        scheduledStartAt: new Date(values.scheduledStartAt).toISOString(),
        scheduledEndAt: new Date(values.scheduledEndAt).toISOString(),
        durationSeconds: values.durationSeconds,
        ...(values.maxScore !== undefined ? { maxScore: values.maxScore } : {}),
        ...(values.passMark !== undefined ? { passMark: values.passMark } : {}),
        ...(values.periodId !== undefined ? { periodId: values.periodId || null } : {}),
        bypassCentreClearance: values.bypassCentreClearance,
      });
      toast.success('Examination updated.');
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update the examination.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl bg-background border border-border shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border sticky top-0 bg-background">
          <div>
            <h2 className="text-sm font-bold text-foreground">Edit examination</h2>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">{exam.code}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 px-5 py-4" noValidate>
          <p className="text-xs text-muted-foreground">
            {exam.status === ExamStatus.SCHEDULED
              ? 'Scheduled exams can still be edited — the question set and centre assignment are locked from LIVE onward.'
              : 'The exam is still a draft — edit freely before scheduling or publishing it.'}
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="editName">Examination name</Label>
              <Input id="editName" {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="editDescription">Description (optional)</Label>
              <Input id="editDescription" {...register('description')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editStart">Scheduled start</Label>
              <Input id="editStart" type="datetime-local" {...register('scheduledStartAt')} />
              {errors.scheduledStartAt && <p className="text-xs text-destructive">{errors.scheduledStartAt.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editEnd">Scheduled end</Label>
              <Input id="editEnd" type="datetime-local" {...register('scheduledEndAt')} />
              {errors.scheduledEndAt && <p className="text-xs text-destructive">{errors.scheduledEndAt.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editDuration">Duration (seconds)</Label>
              <Input id="editDuration" type="number" min={60} {...register('durationSeconds')} />
              {errors.durationSeconds && <p className="text-xs text-destructive">{errors.durationSeconds.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="editMaxScore">Max score (optional)</Label>
                <Input id="editMaxScore" type="number" min={1} {...register('maxScore')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="editPassMark">Pass mark (optional)</Label>
                <Input id="editPassMark" type="number" min={0} {...register('passMark')} />
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-sm font-medium text-foreground">Centre selection & clearance</p>
            <div className="space-y-1.5">
              <Label htmlFor="editPeriod">Exam period</Label>
              <select
                id="editPeriod"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                {...register('periodId')}
              >
                <option value="">No period (no student selection step)</option>
                {periods?.map((period) => (
                  <option key={period.id} value={period.id}>
                    {period.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Students pick ONE writing centre per period; the choice applies to every exam in the period.
              </p>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 cursor-pointer">
              <span className="text-sm text-foreground">Bypass sign-in clearance (any student at any centre)</span>
              <input type="checkbox" className="h-4 w-4 accent-primary" {...register('bypassCentreClearance')} />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || updateExam.isPending}>
              {(isSubmitting || updateExam.isPending) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
