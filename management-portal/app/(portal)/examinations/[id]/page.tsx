import { ExaminationDetail } from '@/components/examinations/examination-detail';

export default async function ExaminationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ExaminationDetail examId={id} />;
}
