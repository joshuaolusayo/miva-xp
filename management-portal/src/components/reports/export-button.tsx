'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { ExportFormat, ReportType } from '@shared/enums';
import { Button } from '@/components/ui/button';
import { useCreateExport } from '@/hooks/use-reports';

interface ExportButtonProps {
  reportType: ReportType;
  params: Record<string, unknown>;
  disabled?: boolean;
  label?: string;
}

/**
 * Triggers the async export pipeline (spec 46-47): POST returns a QUEUED job
 * (202), and the ExportJobsPanel polls until READY. The button itself only
 * needs to confirm "export requested" — it does not wait for the file.
 */
export function ExportButton({ reportType, params, disabled, label = 'Export' }: ExportButtonProps) {
  const [format, setFormat] = useState<ExportFormat>(ExportFormat.CSV);
  const createExport = useCreateExport();
  const requested = createExport.isSuccess && createExport.variables?.reportType === reportType;

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Export format"
        value={format}
        onChange={(e) => setFormat(e.target.value as ExportFormat)}
        disabled={disabled || createExport.isPending}
        className="h-10 w-24 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value={ExportFormat.CSV}>CSV</option>
        <option value={ExportFormat.XLSX}>XLSX</option>
      </select>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || createExport.isPending}
        onClick={() => createExport.mutate({ reportType, format, params })}
      >
        <Download className="h-4 w-4" />
        {createExport.isPending ? 'Requesting…' : requested ? 'Export requested' : label}
      </Button>
      {createExport.isError && <span className="text-xs text-destructive">{createExport.error.message}</span>}
    </div>
  );
}
