import { ExamPageView } from '@/components/exams/exam-page-view';

export default async function ExamPage({
  params,
  searchParams,
}: {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const { examId } = await params;
  const { mode } = await searchParams;
  return <ExamPageView examId={examId} mode={mode === 'cbt' ? 'cbt' : 'personal'} />;
}
