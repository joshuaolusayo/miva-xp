import { CentreDetail } from '@/components/centres/centre-detail';

export default async function CentreDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CentreDetail centreId={id} />;
}
