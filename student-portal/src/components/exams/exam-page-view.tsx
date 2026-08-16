'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, GraduationCap } from 'lucide-react';
import { api, ApiError } from '@/lib/api-client';
import { useStudentSessionStore } from '@/store/student-session-store';
import type { ExamSessionDetail, ExamSessionSummary, SubmitResult } from '@/lib/exam-types';
import { ExamRunner } from '@/components/exam-flow/exam-runner';
import { ExamResult } from '@/components/exam-flow/exam-result';

/**
 * Exam-taking screen (spec sections 69-72). Resolves the student's session
 * for this exam, then renders either the runner (IN_PROGRESS) or the result
 * (SUBMITTED / TIME_EXPIRED). Session state is always re-read from the
 * server — a reload mid-exam resumes, a reload after expiry shows the result.
 * `mode` distinguishes a CBT-centre sign-in (`cbt` — the result screen signs
 * the student out automatically so the next candidate can start) from a
 * personal/remote write (`personal`).
 */
export function ExamPageView({ examId, mode }: { examId: string; mode: 'cbt' | 'personal' }) {
  const router = useRouter();
  const isAuthenticated = useStudentSessionStore((s) => s.isAuthenticated);

  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<ExamSessionDetail | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isAuthenticated) {
        router.replace('/exam-portal');
        return;
      }
      try {
        const sessions = await api.get<ExamSessionSummary[]>('/exam-sessions');
        const summary = sessions.find((s) => s.exam.id === examId);
        if (!summary) {
          if (!cancelled) setError('No examination session found for this exam. Go back and sign in to begin.');
          return;
        }
        const detail = await api.get<ExamSessionDetail>(`/exam-sessions/${summary.id}`);
        if (cancelled) return;
        setSession(detail);
        if (detail.status !== 'IN_PROGRESS') {
          const totalMarks = detail.questions.reduce((sum, q) => sum + q.marks, 0);
          setResult({
            id: detail.id,
            exam: detail.exam,
            status: detail.status,
            endedAt: null,
            expectedEndAt: detail.expectedEndAt,
            score: detail.score,
            totalMarks,
            answered: detail.answered.length,
            passed: summary.exam.passMark !== null && detail.score !== null ? detail.score >= summary.exam.passMark : null,
          });
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load this examination.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, router, examId]);

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{
          background:
            'radial-gradient(130% 120% at 50% 0%, rgba(18,58,92,0.6) 0%, rgba(8,35,57,0) 65%), linear-gradient(160deg, #051726 0%, #082339 50%, #0d2c48 100%)',
        }}
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <div
            className="h-14 w-14 flex items-center justify-center rounded-2xl"
            style={{ background: 'rgba(189,158,127,0.12)', border: '1px solid rgba(189,158,127,0.3)' }}
          >
            <GraduationCap className="h-7 w-7 text-accent animate-pulse" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Preparing your examination…</p>
            <p className="mt-1 text-xs text-white/50">Loading your session and questions.</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-4"
        style={{
          background:
            'radial-gradient(130% 120% at 50% 0%, rgba(18,58,92,0.6) 0%, rgba(8,35,57,0) 65%), linear-gradient(160deg, #051726 0%, #082339 50%, #0d2c48 100%)',
        }}
      >
        <div className="w-full max-w-md rounded-2xl bg-card p-6 text-center shadow-elevated">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-foreground">Could not load this examination.</p>
          <p className="mt-1 text-xs text-muted-foreground">{error}</p>
          <Link
            href="/exam-portal"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            Back to the exam portal
          </Link>
        </div>
      </div>
    );
  }

  if (result) {
    return <ExamResult result={result} questionCount={session?.questions.length ?? 0} mode={mode} />;
  }

  if (session) {
    return <ExamRunner session={session} onFinished={setResult} />;
  }

  return null;
}
