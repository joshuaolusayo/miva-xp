import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { Paginated, Student } from '@/types/api';

export interface CreateStudentInput {
  studentIdentifier: string;
  name: string;
  email?: string;
}

export interface AssignStudentCentreInput {
  periodId: string;
  centreId: string;
  reason: string;
}

export function useStudents(params: { page?: number; pageSize?: number; search?: string; status?: string } = {}) {
  return useQuery({
    queryKey: ['students', params],
    queryFn: () => api.get<Paginated<Student>>('/students', params),
  });
}

export function useCreateStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateStudentInput) => api.post<{ student: Student; temporaryPassword: string }>('/students', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students'] }),
  });
}

export function useResetStudentCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ student: Student; temporaryPassword: string }>(`/students/${id}/reset-credentials`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students'] }),
  });
}

export function useAssignStudentCentre() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: AssignStudentCentreInput }) =>
      api.post(`/students/${id}/centre-assignment`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students'] }),
  });
}
