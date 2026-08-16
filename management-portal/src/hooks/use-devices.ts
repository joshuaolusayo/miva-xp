import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { DeviceRecord, DeviceSummary, Paginated } from '@/types/api';

export function useDeviceSummary(centreId?: string) {
  return useQuery({
    queryKey: ['devices', 'summary', centreId ?? 'platform'],
    queryFn: () => api.get<DeviceSummary>('/devices/summary', centreId ? { centreId } : undefined),
    // Fallback poll even without a live socket update — matches the
    // backend's ~15s reconciliation cadence loosely.
    refetchInterval: 20_000,
  });
}

export function useDevices(params: { centreId?: string; status?: string; page?: number; pageSize?: number } = {}) {
  return useQuery({
    queryKey: ['devices', 'list', params],
    queryFn: () => api.get<Paginated<DeviceRecord>>('/devices', params),
  });
}

export function useBlockDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<DeviceRecord>(`/devices/${id}/block`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['devices'] }),
  });
}

export function useUnblockDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<DeviceRecord>(`/devices/${id}/unblock`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['devices'] }),
  });
}
