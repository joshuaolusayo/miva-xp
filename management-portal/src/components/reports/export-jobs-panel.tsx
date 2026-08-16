'use client';

import { Download, Loader2 } from 'lucide-react';
import { ExportStatus } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useDownloadExport, useExportJobs } from '@/hooks/use-reports';

const statusVariant: Record<ExportStatus, 'default' | 'secondary' | 'success' | 'destructive' | 'warning'> = {
  QUEUED: 'secondary',
  PROCESSING: 'warning',
  READY: 'success',
  FAILED: 'destructive',
};

const reportLabels: Record<string, string> = {
  EXAMINATION_SUMMARY: 'Examination summary',
  CENTRE_ATTENDANCE: 'Centre attendance',
  CENTRE_UTILISATION: 'Centre utilisation',
  UNIQUE_STUDENTS: 'Unique students',
};

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ExportJobsPanel() {
  const { data, isLoading } = useExportJobs();
  const download = useDownloadExport();
  const jobs = data?.items ?? [];

  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            {['Report', 'Format', 'Requested', 'Status', 'Size', ''].map((h) => (
              <th key={h} className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                Loading exports…
              </td>
            </tr>
          )}
          {!isLoading && jobs.length === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                No export jobs yet. Request one from any report above — it appears here within seconds.
              </td>
            </tr>
          )}
          {jobs.map((job) => (
            <tr key={job.id} className="border-t border-border">
              <td className="px-5 py-3.5 font-medium text-foreground">{reportLabels[job.reportType] ?? job.reportType}</td>
              <td className="px-5 py-3.5 uppercase text-xs">{job.format}</td>
              <td className="px-5 py-3.5 text-xs text-muted-foreground">
                {new Date(job.requestedAt).toLocaleString()}
                {job.requestedBy ? ` · ${job.requestedBy.email}` : ''}
              </td>
              <td className="px-5 py-3.5">
                <Badge variant={statusVariant[job.status] ?? 'secondary'}>{job.status}</Badge>
              </td>
              <td className="px-5 py-3.5 text-xs tabular-nums text-muted-foreground">
                {job.status === 'FAILED' ? job.errorMessage : formatBytes(job.sizeBytes)}
              </td>
              <td className="px-5 py-3.5 text-right">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={job.status !== 'READY' || download.isPending}
                  onClick={() => download.mutate(job)}
                  title="Download"
                >
                  {download.isPending && download.variables?.id === job.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
