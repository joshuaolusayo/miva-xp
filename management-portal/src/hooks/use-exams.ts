import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExamAvailabilityMode } from '@shared/enums';
import { api } from '@/lib/api-client';
import { Exam, Paginated } from '@/types/api';

export interface CreateExamInput {
  code: string;
  name: string;
  description?: string;
  instructions?: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  durationSeconds: number;
  maxScore?: number;
  passMark?: number;
  availabilityMode?: ExamAvailabilityMode;
  periodId?: string;
  bypassCentreClearance?: boolean;
}

export type UpdateExamInput = Partial<Omit<CreateExamInput, 'periodId'>> & {
  availabilityMode?: ExamAvailabilityMode;
  periodId?: string | null;
};

export function useExams(params: { page?: number; pageSize?: number; search?: string; status?: string } = {}) {
  return useQuery({
    queryKey: ['exams', params],
    queryFn: () => api.get<Paginated<Exam>>('/exams', params),
  });
}

export function useExam(id: string | undefined) {
  return useQuery({
    queryKey: ['exams', 'detail', id],
    queryFn: () => api.get<Exam>(`/exams/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateExamInput) => api.post<Exam>('/exams', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exams'] }),
  });
}

export function useUpdateExam(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateExamInput) => api.patch<Exam>(`/exams/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exams'] }),
  });
}

export function useExamLifecycleAction(action: 'schedule' | 'publish' | 'pause' | 'resume' | 'close' | 'archive' | 'reopen') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Exam>(`/exams/${id}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exams'] }),
  });
}
