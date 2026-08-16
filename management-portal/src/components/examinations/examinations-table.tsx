'use client';

import Link from 'next/link';
import { ExamStatus } from '@shared/enums';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmtDateTime } from '@/lib/utils';
import type { Exam } from '@/types/api';

const STATUS_VARIANT: Record<ExamStatus, 'secondary' | 'warning' | 'success' | 'outline' | 'destructive'> = {
  DRAFT: 'secondary',
  SCHEDULED: 'warning',
  LIVE: 'success',
  PAUSED: 'warning',
  CLOSED: 'outline',
  ARCHIVED: 'outline',
};

interface ExaminationsTableProps {
  items?: Exam[];
  isLoading: boolean;
  pending: { publish: boolean; resume: boolean; close: boolean };
  onPublish: (id: string) => void;
  onResume: (id: string) => void;
  onClose: (id: string) => void;
}

export function ExaminationsTable({ items, isLoading, pending, onPublish, onResume, onClose }: ExaminationsTableProps) {
  return (
    <div className="rounded-xl border border-border overflow-hidden shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-primary text-white">
          <tr className="text-left">
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Examination</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Scheduled</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Centres</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70">Status</th>
            <th className="px-5 py-3.5 font-semibold text-xs uppercase tracking-wide text-white/70 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading && (
            <tr>
              <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                Loading…
              </td>
            </tr>
          )}
          {!isLoading && (items?.length ?? 0) === 0 && (
            <tr>
              <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                No examinations yet. Create the first one to get started.
              </td>
            </tr>
          )}
          {items?.map((exam) => (
            <tr key={exam.id} className="border-t border-border transition-colors hover:bg-secondary/60">
              <td className="px-5 py-4">
                <Link href={`/examinations/${exam.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                  {exam.name}
                </Link>
                <p className="text-xs text-muted-foreground mt-0.5">{exam.code}</p>
              </td>
              <td className="px-5 py-4 text-muted-foreground">{fmtDateTime(exam.scheduledStartAt)}</td>
              <td className="px-5 py-4 text-right tabular-nums">{exam._count?.examCentres ?? 0}</td>
              <td className="px-5 py-4">
                <Badge variant={STATUS_VARIANT[exam.status]}>{exam.status}</Badge>
              </td>
              <td className="px-5 py-4 text-right space-x-2">
                {(exam.status === 'DRAFT' || exam.status === 'SCHEDULED') && (
                  <Button size="sm" variant="outline" onClick={() => onPublish(exam.id)} disabled={pending.publish}>
                    Publish
                  </Button>
                )}
                {exam.status === 'PAUSED' && (
                  <Button size="sm" variant="outline" onClick={() => onResume(exam.id)} disabled={pending.resume}>
                    Resume
                  </Button>
                )}
                {(exam.status === 'LIVE' || exam.status === 'PAUSED') && (
                  <Button size="sm" variant="outline" onClick={() => onClose(exam.id)} disabled={pending.close}>
                    Close
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
