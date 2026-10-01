'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api-client';
import { getDeviceIdentifier } from '@/lib/device-identifier';
import { useStudentSessionStore, type StudentSession } from '@/store/student-session-store';
import { PasswordInput } from '@/components/ui/password-input';
import type { ValidateCentreAccessResult } from '@/lib/exam-types';

/**
 * The at-the-centre sign-in panel (spec section 96.2): the centre proves
 * WHERE the browser is (centre principal), this form proves WHO is writing
 * (student principal). It runs the three Phase 5 steps in order:
 *   1. POST /exam-access/centre/validate  (centre token — clearance gate)
 *   2. POST /auth/student-login           (issues the student token)
 *   3. POST /exam-sessions                (authoritative, transactional start)
 * then hands the active session to the exam-taking page.
 */
export function StudentSignInForm({
  examId,
  examCode,
  centreId,
}: {
  examId: string;
  examCode: string;
  centreId: string;
}) {
  const router = useRouter();
  const setSession = useStudentSessionStore((s) => s.setSession);

  const [studentIdentifier, setStudentIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const identifier = studentIdentifier.trim();
    if (!identifier || !password) {
      setError('Enter both the Matric Number and password.');
      return;
    }

    setSubmitting(true);
    try {
      const validation = await api.post<ValidateCentreAccessResult>('/exam-access/centre/validate', {
        examId,
        studentIdentifier: identifier,
      });
      if (!validation.cleared) {
        const expected = validation.expectedCentre;
        setError(
          expected
            ? `${validation.message} Expected centre: ${expected.name} (${expected.centreId}), ${expected.city}, ${expected.state}. Ask the student to go there, or ask a platform administrator to reassign them.`
            : validation.message,
        );
        return;
      }

      const login = await api.post<{ accessToken: string; student: StudentSession }>('/auth/student-login', {
        studentIdentifier: identifier,
        password,
      });
      setSession(login);

      await api.post('/exam-sessions', {
        examId,
        centreId,
        deviceIdentifier: getDeviceIdentifier(),
      });

      router.push(`/exams/${examId}?mode=cbt`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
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
          className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="text-sm font-medium text-foreground">
          Password
        </label>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            className="h-10"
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
          'w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors',
          'inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:pointer-events-none',
        )}
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        Sign in and start {examCode}
      </button>
    </form>
  );
}
