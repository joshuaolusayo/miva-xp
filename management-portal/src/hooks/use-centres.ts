import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { Centre, Paginated } from '@/types/api';

export interface CreateCentreInput {
  name: string;
  organisationName?: string;
  state: string;
  city: string;
  address: string;
  latitude?: number;
  longitude?: number;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  declaredCapacity: number;
  maxConcurrentDevices: number;
}

export type UpdateCentreInput = Partial<CreateCentreInput>;

export function useCentres(params: { page?: number; pageSize?: number; search?: string; status?: string } = {}) {
  return useQuery({
    queryKey: ['centres', params],
    queryFn: () => api.get<Paginated<Centre>>('/centres', params),
  });
}

export function useCentre(id: string | undefined) {
  return useQuery({
    queryKey: ['centres', 'detail', id],
    queryFn: () => api.get<Centre>(`/centres/${id}`),
    enabled: Boolean(id),
  });
}

/** Platform-wide total — a dedicated backend aggregate, NOT a sum over whatever page happens to be loaded (see backend CentresService.capacitySummary doc comment). */
export function useCentreCapacitySummary() {
  return useQuery({
    queryKey: ['centres', 'capacity-summary'],
    queryFn: () => api.get<{ totalDeclaredCapacity: number; centreCount: number }>('/centres/capacity-summary'),
  });
}

export function useCreateCentre() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateCentreInput) => api.post<{ centre: Centre; temporaryPassword: string }>('/centres', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}

export function useUpdateCentre(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateCentreInput) => api.patch<Centre>(`/centres/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}

export function useSuspendCentre() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post<Centre>(`/centres/${id}/suspend`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}

export function useActivateCentre() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Centre>(`/centres/${id}/activate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}

export function useResetCentreCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ centre: Centre; temporaryPassword: string }>(`/centres/${id}/reset-credentials`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}

export function useGeocodeCentre() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Centre>(`/centres/${id}/geocode`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['centres'] }),
  });
}
