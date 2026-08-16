'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3, LogOut, Send, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStudentSessionStore } from '@/store/student-session-store';
import type { SubmitResult } from '@/lib/exam-types';

const RING_RADIUS = 78;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** How long the CBT result screen stays before auto-signing the student out. */
const CBT_RETURN_SECONDS = 10;

/**
 * Terminal state for an exam session — SUBMITTED or TIME_EXPIRED (spec
 * section 71/72). An animated score ring (objective questions only, exactly
 * as the server scored them) over a navy hero, with a clean stats panel.
 *
 * In CBT mode (`mode === 'cbt'`, i.e. a centre operator signed this student
 * in), the screen adds an auto-sign-out: after a short countdown the student
 * is logged out server-side (POST /auth/student-logout) and the browser
 * returns to the exam portal's centre list so the next candidate can sign in.
 */
export function ExamResult({
  result,
  questionCount,
  mode = 'personal',
}: {
  result: SubmitResult;
  questionCount: number;
  mode?: 'cbt' | 'personal';
}) {
  const router = useRouter();
  const clearStudent = useStudentSessionStore((s) => s.clearSession);
  const cbt = mode === 'cbt';
  const [secondsLeft, setSecondsLeft] = useState(CBT_RETURN_SECONDS);
  const returningRef = useRef(false);

  const expired = result.status === 'TIME_EXPIRED';
  const passed = result.passed;
  const score = result.score ?? 0;
  const pct = result.totalMarks === 0 ? 0 : Math.round((score / result.totalMarks) * 100);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 60);
    return () => clearTimeout(t);
  }, []);

  async function returnToPortal() {
    if (returningRef.current) return;
    returningRef.current = true;
    try {
      await fetch('/api/v1/auth/student-logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Best-effort server revoke — the local session is cleared regardless.
    }
    clearStudent();
    router.replace('/exam-portal');
  }

  useEffect(() => {
    if (!cbt) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          void returnToPortal();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cbt]);

  const ringColor = expired
    ? '#f59e0b'
    : passed === false
      ? '#e11d48'
      : passed === true
        ? '#10b981'
        : '#bd9e7f';
  const offset = mounted ? RING_CIRCUMFERENCE - (pct / 100) * RING_CIRCUMFERENCE : RING_CIRCUMFERENCE;

  const badge = expired
    ? { label: 'Time expired', className: 'bg-amber-400/20 text-amber-200 border-amber-400/30', icon: AlertTriangle }
    : passed === false
      ? { label: 'Not passed', className: 'bg-rose-500/20 text-rose-200 border-rose-400/30', icon: XCircle }
      : passed === true
        ? { label: 'Passed', className: 'bg-emerald-400/20 text-emerald-200 border-emerald-400/30', icon: CheckCircle2 }
        : { label: 'Submitted', className: 'bg-white/10 text-white/70 border-white/15', icon: Send };

  const BadgeIcon = badge.icon;

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4 py-12"
      style={{
        background:
          'radial-gradient(130% 120% at 50% 0%, rgba(18,58,92,0.6) 0%, rgba(8,35,57,0) 65%), linear-gradient(160deg, #051726 0%, #082339 50%, #0d2c48 100%)',
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none fixed -right-24 -top-24 h-96 w-96 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.14) 0%, transparent 70%)' }}
      />

      <div className="relative w-full max-w-lg rounded-3xl bg-card shadow-elevated overflow-hidden">
        <div
          className="px-8 pt-8 pb-6 text-center relative overflow-hidden"
          style={{
            background:
              'radial-gradient(120% 140% at 100% 0%, rgba(189,158,127,0.2) 0%, rgba(189,158,127,0) 55%), linear-gradient(160deg, #0d2c48 0%, #082339 55%, #051726 100%)',
          }}
        >
          <div className="flex items-center justify-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent">
              {result.exam.code}
            </span>
            <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide', badge.className)}>
              <BadgeIcon className="h-3 w-3" /> {badge.label}
            </span>
          </div>
          <p className="mt-1 text-lg font-bold text-white">{result.exam.name}</p>

          <div className="relative mx-auto mt-6 h-44 w-44">
            <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
              <circle cx="100" cy="100" r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="12" />
              <circle
                cx="100"
                cy="100"
                r={RING_RADIUS}
                fill="none"
                stroke={ringColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={offset}
                style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(0.22, 1, 0.36, 1)' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <p className="text-4xl font-bold text-white tabular-nums tracking-tight">{score}</p>
              <p className="text-xs text-white/50 tabular-nums mt-0.5">
                of {result.totalMarks} marks
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm font-semibold text-white">{pct}% correct</p>
          {expired && (
            <p className="mt-1 text-xs text-white/50 flex items-center justify-center gap-1.5">
              <Clock3 className="h-3.5 w-3.5" /> Time ran out and your answers were submitted automatically.
            </p>
          )}
        </div>

        <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            <ResultTile label="Answered" value={`${result.answered}`} hint={questionCount ? `of ${questionCount}` : 'questions'} />
            <ResultTile label="Score" value={`${score}`} hint={`of ${result.totalMarks}`} />
            <ResultTile label="Percentage" value={`${pct}%`} hint="objective only" />
          </div>

          <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
            {passed === true && 'Congratulations — you met the pass mark for this examination.'}
            {passed === false && 'You did not meet the pass mark for this examination.'}
            {passed === null &&
              'Your answers have been recorded. The platform administrator can confirm your final grade.'}
          </p>

          {cbt ? (
            <>
              <button
                onClick={() => void returnToPortal()}
                className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
              >
                <LogOut className="h-4 w-4" /> Sign out and return to the exam list
              </button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5" />
                Automatically signing this candidate out in {secondsLeft}s so the next student can begin.
              </p>
            </>
          ) : (
            <Link
              href="/exam-portal"
              className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
            >
              <ArrowLeft className="h-4 w-4" /> Back to the exam portal
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultTile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-background p-3 text-center">
      <p className="text-xl font-bold text-foreground tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      {hint && <p className="text-[11px] text-muted-foreground/80">{hint}</p>}
    </div>
  );
}
