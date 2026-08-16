import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExportFormat, ReportType } from '@shared/enums';
import { api } from '@/lib/api-client';
import {
  ExportJobRecord,
  Paginated,
  ReportCentreAttendance,
  ReportCentreUtilisationRow,
  ReportExamSummary,
  ReportUniqueStudentsRow,
} from '@/types/api';

/**
 * Phase 7 report data + export-job hooks. Report data is read-only and reused
 * by the export pipeline server-side; exports are requested here (POST → 202
 * queued job), then polled until READY, then downloaded as a blob via
 * api.getBlob (which shares the same Bearer-token + 401-refresh path).
 */

export function useReportExamSummary(examId: string | undefined) {
  return useQuery({
    queryKey: ['reports', 'exam-summary', examId],
    queryFn: () => api.get<ReportExamSummary>('/reports/exam-summary', { examId }),
    enabled: Boolean(examId),
  });
}

export function useReportCentreAttendance(centreId: string | undefined, examId?: string) {
  return useQuery({
    queryKey: ['reports', 'centre-attendance', centreId, examId],
    queryFn: () => api.get<ReportCentreAttendance>('/reports/centre-attendance', { centreId, examId }),
    enabled: Boolean(centreId),
  });
}

export function useCentreUtilisation(params: { state?: string; city?: string; from?: string; to?: string } = {}) {
  return useQuery({
    queryKey: ['reports', 'centre-utilisation', params],
    queryFn: () => api.get<{ items: ReportCentreUtilisationRow[]; total: number }>('/reports/centre-utilisation', params),
  });
}

export function useUniqueStudents(params: { by: 'exam' | 'centre' | 'state' | 'date'; examId?: string; centreId?: string; from?: string; to?: string }) {
  return useQuery({
    queryKey: ['reports', 'unique-students', params],
    queryFn: () => api.get<{ by: string; items: ReportUniqueStudentsRow[] }>('/reports/unique-students', params),
    enabled: Boolean(params.by),
  });
}

function hasPending(jobs: ExportJobRecord[] | undefined): boolean {
  return (jobs ?? []).some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
}

export function useExportJobs() {
  return useQuery({
    queryKey: ['reports', 'exports'],
    queryFn: () => api.get<Paginated<ExportJobRecord>>('/reports/exports', { page: 1, pageSize: 20 }),
    refetchInterval: (query) => (hasPending(query.state.data?.items) ? 2000 : 15000),
  });
}

export function useCreateExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { reportType: ReportType; format: ExportFormat; params: Record<string, unknown> }) =>
      api.post<ExportJobRecord>('/reports/exports', input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reports', 'exports'] });
      void qc.refetchQueries({ queryKey: ['reports', 'exports'] });
    },
  });
}

export function useDownloadExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (job: ExportJobRecord) => {
      const blob = await api.getBlob(`/reports/exports/${job.id}/download`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = job.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reports', 'exports'] }),
  });
}
