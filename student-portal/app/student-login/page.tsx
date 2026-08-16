import { StudentLoginForm } from '@/components/auth/student-login-form';

export default async function StudentLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <StudentLoginForm next={next ?? '/student'} />;
}
