import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { ExamPeriod } from '@/types/api';

export interface CreateExamPeriodInput {
  name: string;
  startsAt: string;
  endsAt: string;
}

export interface UpdateExamPeriodInput {
  name?: string;
  startsAt?: string;
  endsAt?: string;
}

function invalidatePeriods(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['exam-periods'] });
  qc.invalidateQueries({ queryKey: ['exam-periods', 'current'] });
}

export function useExamPeriods() {
  return useQuery({
    queryKey: ['exam-periods'],
    queryFn: () => api.get<ExamPeriod[]>('/exam-periods'),
  });
}

export function useExamPeriod(id: string | undefined) {
  return useQuery({
    queryKey: ['exam-periods', 'detail', id],
    queryFn: () => api.get<ExamPeriod>(`/exam-periods/${id}`),
    enabled: Boolean(id),
  });
}

export function useCurrentExamPeriod() {
  return useQuery({
    queryKey: ['exam-periods', 'current'],
    queryFn: () => api.get<ExamPeriod>('/exam-periods/current'),
    retry: false,
  });
}

export function useCreateExamPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateExamPeriodInput) => api.post<ExamPeriod>('/exam-periods', data),
    onSuccess: () => invalidatePeriods(qc),
  });
}

export function useUpdateExamPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateExamPeriodInput }) => api.patch<ExamPeriod>(`/exam-periods/${id}`, data),
    onSuccess: () => invalidatePeriods(qc),
  });
}

export function useAttachExamsToPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, examIds }: { id: string; examIds: string[] }) => api.post<ExamPeriod>(`/exam-periods/${id}/exams`, { examIds }),
    onSuccess: () => invalidatePeriods(qc),
  });
}

export function useRemoveExamFromPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ periodId, examId }: { periodId: string; examId: string }) => api.delete<ExamPeriod>(`/exam-periods/${periodId}/exams/${examId}`),
    onSuccess: () => invalidatePeriods(qc),
  });
}

export function useDeleteExamPeriod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string; detachedExams: number; purgedSelections: number }>(`/exam-periods/${id}`),
    onSuccess: () => invalidatePeriods(qc),
  });
}
