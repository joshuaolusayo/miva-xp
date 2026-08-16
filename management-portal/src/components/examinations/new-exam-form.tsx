'use client';

import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { ExamAvailabilityMode } from '@shared/enums';
import { useCreateExam } from '@/hooks/use-exams';
import { useExamPeriods } from '@/hooks/use-exam-periods';
import { ApiError } from '@/lib/api-client';

const schema = z
  .object({
    code: z.string().min(1, 'Required'),
    name: z.string().min(1, 'Required'),
    description: z.string().optional(),
    scheduledStartAt: z.string().min(1, 'Required'),
    scheduledEndAt: z.string().min(1, 'Required'),
    durationSeconds: z.coerce.number().int().min(60, 'At least 60 seconds'),
    maxScore: z.coerce.number().int().min(1).optional(),
    passMark: z.coerce.number().int().min(0).optional(),
    availabilityMode: z.enum([ExamAvailabilityMode.ALL_ACTIVE_CENTRES, ExamAvailabilityMode.SELECTED_CENTRES]),
    periodId: z.string().optional(),
    bypassCentreClearance: z.boolean().default(false),
  })
  .refine((v) => new Date(v.scheduledEndAt) > new Date(v.scheduledStartAt), {
    message: 'Must be after the start time',
    path: ['scheduledEndAt'],
  });

type FormValues = z.infer<typeof schema>;

export function NewExamForm() {
  const router = useRouter();
  const createExam = useCreateExam();
  const { data: periods } = useExamPeriods();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { availabilityMode: ExamAvailabilityMode.ALL_ACTIVE_CENTRES },
  });

  async function onSubmit(values: FormValues) {
    try {
      const exam = await createExam.mutateAsync({
        ...values,
        scheduledStartAt: new Date(values.scheduledStartAt).toISOString(),
        scheduledEndAt: new Date(values.scheduledEndAt).toISOString(),
      });
      toast.success('Examination created as a draft.');
      router.push(`/examinations/${exam.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the examination.');
    }
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="code">Examination code</Label>
              <Input id="code" placeholder="e.g. CSC101-2026" {...register('code')} />
              {errors.code && <p className="text-xs text-destructive">{errors.code.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">Examination name</Label>
              <Input id="name" {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="description">Description (optional)</Label>
              <Input id="description" {...register('description')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scheduledStartAt">Scheduled start</Label>
              <Input id="scheduledStartAt" type="datetime-local" {...register('scheduledStartAt')} />
              {errors.scheduledStartAt && <p className="text-xs text-destructive">{errors.scheduledStartAt.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scheduledEndAt">Scheduled end</Label>
              <Input id="scheduledEndAt" type="datetime-local" {...register('scheduledEndAt')} />
              {errors.scheduledEndAt && <p className="text-xs text-destructive">{errors.scheduledEndAt.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="durationSeconds">Duration (seconds)</Label>
              <Input id="durationSeconds" type="number" min={60} placeholder="e.g. 5400" {...register('durationSeconds')} />
              {errors.durationSeconds && <p className="text-xs text-destructive">{errors.durationSeconds.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="maxScore">Max score (optional)</Label>
              <Input id="maxScore" type="number" min={1} {...register('maxScore')} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="passMark">Pass mark (optional)</Label>
              <Input id="passMark" type="number" min={0} {...register('passMark')} />
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-sm font-medium text-foreground">Centre availability</p>
            <div className="space-y-1.5">
              <Label htmlFor="availabilityMode">Which centres can host this examination?</Label>
              <select
                id="availabilityMode"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                {...register('availabilityMode')}
              >
                <option value={ExamAvailabilityMode.ALL_ACTIVE_CENTRES}>
                  All active CBT centres (default)
                </option>
                <option value={ExamAvailabilityMode.SELECTED_CENTRES}>
                  Only selected centres — I&apos;ll pick them after creating
                </option>
              </select>
              <p className="text-xs text-muted-foreground">
                Every active centre can host by default. Switch to &quot;selected centres&quot; only if the exam must be
                prevented at certain locations — you can change this until the exam goes live.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="periodId">Exam period</Label>
              <select
                id="periodId"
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
                Students choose ONE writing centre per exam period; the choice applies to every exam in the period.
              </p>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 cursor-pointer">
              <span className="text-sm text-foreground">Bypass sign-in clearance (any student at any centre)</span>
              <input type="checkbox" className="h-4 w-4 accent-primary" {...register('bypassCentreClearance')} />
            </label>
          </div>

          <Button type="submit" disabled={isSubmitting}>
            Create examination
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
