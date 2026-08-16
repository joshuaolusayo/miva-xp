import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ExamMonitoringView } from '@/components/monitoring/exam-monitoring-view';

export default async function ExaminationMonitoringDetailPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <Link
        href="/examinations/monitoring"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-2"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Live monitoring
      </Link>
      <ExamMonitoringView examId={examId} />
    </div>
  );
}
