import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRole } from '@shared/enums';
import { api } from '@/lib/api-client';
import { Paginated, PortalUserRecord } from '@/types/api';

export interface CreateUserInput {
  name: string;
  email: string;
  role: UserRole;
  permissions?: string[];
}

export function useUsers(params: { page?: number; search?: string } = {}) {
  return useQuery({
    queryKey: ['users', params],
    queryFn: () => api.get<Paginated<PortalUserRecord>>('/users', params),
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateUserInput) =>
      api.post<{ user: PortalUserRecord; temporaryPassword: string }>('/users', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
}
