import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { AuditLogRecord, Paginated } from '@/types/api';

export function useAuditLogs(params: { page?: number; entityType?: string } = {}) {
  return useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => api.get<Paginated<AuditLogRecord>>('/audit-logs', params),
  });
}
