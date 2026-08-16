import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { ExamCentreAssignment } from '@/types/api';

export function useExamCentreAssignments(examId: string | undefined) {
  return useQuery({
    queryKey: ['exam-centres', examId],
    queryFn: () => api.get<ExamCentreAssignment[]>(`/exams/${examId}/centres`),
    enabled: Boolean(examId),
  });
}

export function useAssignExamCentres(examId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (centreIds: string[]) => api.put<ExamCentreAssignment[]>(`/exams/${examId}/centres`, { centreIds }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exam-centres', examId] });
      qc.invalidateQueries({ queryKey: ['exams', 'detail', examId] });
    },
  });
}

export function useUpdateExamCentreAssignment(examId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ centreId, ...data }: { centreId: string; enabled?: boolean; capacity?: number | null }) =>
      api.patch<ExamCentreAssignment>(`/exams/${examId}/centres/${centreId}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exam-centres', examId] }),
  });
}
