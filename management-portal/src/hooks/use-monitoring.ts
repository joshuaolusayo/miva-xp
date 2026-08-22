import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import {
  AttendanceCentreRow,
  CentreMonitoring,
  CentreMonitoringRow,
  CentreAttendance,
  ExamAttendance,
  ExamMonitoring,
  ExamStudentRoster,
  LiveExamRow,
  LiveSession,
  OperationalAlertRecord,
  Paginated,
  StudentRosterStatus,
} from '@/types/api';

/**
 * Live monitoring + attendance queries (Phase 6, spec sections 38-43 / 50).
 * All views are read-only; live dashboards poll every 15s as a fallback on
 * top of the socket-driven invalidation in use-realtime-monitoring.ts.
 */
const LIVE_INTERVAL = 15_000;

export function useLiveExams() {
  return useQuery({
    queryKey: ['monitoring', 'exams'],
    queryFn: () => api.get<LiveExamRow[]>('/monitoring/exams'),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useExamMonitoring(examId: string | undefined) {
  return useQuery({
    queryKey: ['monitoring', 'exams', examId],
    queryFn: () => api.get<ExamMonitoring>(`/monitoring/exams/${examId}`),
    enabled: Boolean(examId),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useExamAttendance(examId: string | undefined) {
  return useQuery({
    queryKey: ['monitoring', 'attendance', 'exam', examId],
    queryFn: () => api.get<ExamAttendance>(`/monitoring/exams/${examId}/attendance`),
    enabled: Boolean(examId),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useExamStudentRoster(
  examId: string | undefined,
  params: { centreId?: string; status?: StudentRosterStatus } = {},
) {
  return useQuery({
    queryKey: ['monitoring', 'attendance', 'exam-students', examId, params],
    queryFn: () => api.get<ExamStudentRoster>(`/monitoring/exams/${examId}/students`, params),
    enabled: Boolean(examId),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useCentreMonitoringList(params: { state?: string; city?: string; status?: string } = {}) {
  return useQuery({
    queryKey: ['monitoring', 'centres', params],
    queryFn: () => api.get<{ items: CentreMonitoringRow[]; total: number }>('/monitoring/centres', params),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useCentreMonitoring(centreId: string | undefined) {
  return useQuery({
    queryKey: ['monitoring', 'centres', centreId],
    queryFn: () => api.get<CentreMonitoring>(`/monitoring/centres/${centreId}`),
    enabled: Boolean(centreId),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useCentreAttendance(centreId: string | undefined) {
  return useQuery({
    queryKey: ['monitoring', 'attendance', 'centre', centreId],
    queryFn: () => api.get<CentreAttendance>(`/monitoring/centres/${centreId}/attendance`),
    enabled: Boolean(centreId),
  });
}

export function useLiveSessions(params: { examId?: string; centreId?: string; limit?: number } = {}) {
  return useQuery({
    queryKey: ['monitoring', 'sessions', params],
    queryFn: () => api.get<{ items: LiveSession[] }>('/monitoring/sessions', params),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useAlerts(params: { page?: number; pageSize?: number; type?: string } = {}) {
  return useQuery({
    queryKey: ['monitoring', 'alerts', params],
    queryFn: () => api.get<Paginated<OperationalAlertRecord>>('/monitoring/alerts', params),
    refetchInterval: LIVE_INTERVAL,
  });
}

export function useAcknowledgeAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<OperationalAlertRecord>(`/monitoring/alerts/${id}/acknowledge`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['monitoring', 'alerts'] }),
  });
}

// Re-exported for components that render drill-down tables.
export type { AttendanceCentreRow };
