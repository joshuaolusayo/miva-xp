'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useExamLifecycleAction, useExams } from '@/hooks/use-exams';
import { ApiError } from '@/lib/api-client';
import { ExaminationsTable } from './examinations-table';
import { ExaminationSearch } from './examination-search';

/** Examinations list page — search, table, and quick publish/resume/close actions. */
export function ExaminationsList() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useExams({ search: search || undefined });
  const publish = useExamLifecycleAction('publish');
  const resume = useExamLifecycleAction('resume');
  const close = useExamLifecycleAction('close');

  async function handlePublish(id: string) {
    try {
      await publish.mutateAsync(id);
      toast.success('Examination is now live.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not publish this examination.');
    }
  }

  async function handleResume(id: string) {
    try {
      await resume.mutateAsync(id);
      toast.success('Examination resumed.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not resume this examination.');
    }
  }

  async function handleClose(id: string) {
    try {
      await close.mutateAsync(id);
      toast.success('Examination closed.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not close this examination.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Examinations</h1>
          <p className="text-sm text-muted-foreground mt-1">{data?.total ?? 0} examination(s)</p>
        </div>
        <Button asChild>
          <Link href="/examinations/new">
            <Plus className="h-4 w-4" /> Create examination
          </Link>
        </Button>
      </div>

      <ExaminationSearch value={search} onChange={setSearch} />

      <ExaminationsTable
        items={data?.items}
        isLoading={isLoading}
        pending={{ publish: publish.isPending, resume: resume.isPending, close: close.isPending }}
        onPublish={handlePublish}
        onResume={handleResume}
        onClose={handleClose}
      />
    </div>
  );
}
