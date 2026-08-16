import { redirect } from 'next/navigation';

/** Legacy route — the exam list now lives at /exam-portal. */
export default function ExamsPage() {
  redirect('/exam-portal');
}
