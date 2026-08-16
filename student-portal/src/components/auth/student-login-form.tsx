'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api-client';
import { useStudentSessionStore, type StudentSession } from '@/store/student-session-store';
import { PasswordInput } from '@/components/ui/password-input';

/**
 * Student-as-principal sign-in (spec section 29, Phase 5). Routes the student
 * to their personal dashboard (`/student`, the default `next`) where they see
 * pending tasks — choose a writing centre or write from home — and, when it is
 * exam time, a button into the Exam Portal. The Exam Portal itself can pass
 * `?next=/exam-portal` so a student who arrived there first lands back on the
 * exam list after signing in.
 */
export function StudentLoginForm({ next = '/student' }: { next?: string }) {
  const router = useRouter();
  const setSession = useStudentSessionStore((s) => s.setSession);

  const [studentIdentifier, setStudentIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!studentIdentifier.trim() || !password) {
      setError('Enter both your Matric Number and password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.post<{ accessToken: string; student: StudentSession }>('/auth/student-login', {
        studentIdentifier: studentIdentifier.trim(),
        password,
      });
      setSession(result);
      router.push(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>

        <h1 className="text-lg font-bold text-foreground mb-1">Student sign in</h1>
        <p className="text-sm text-muted-foreground mb-6">Use the Matric Number and password issued by your institution.</p>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="studentIdentifier" className="text-sm font-medium text-foreground">
              Matric Number
            </label>
            <input
              id="studentIdentifier"
              placeholder="MIV/2023/001"
              autoComplete="off"
              autoCapitalize="characters"
              value={studentIdentifier}
              onChange={(e) => setStudentIdentifier(e.target.value)}
              className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={cn(
              'w-full h-11 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors',
              'inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:pointer-events-none',
            )}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </button>
        </form>
      </div>
    </div>
  );
}
