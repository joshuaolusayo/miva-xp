'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api-client';
import type { ExamSessionDetail, SubmitResult } from '@/lib/exam-types';
import { ExamCockpit, type SaveState } from './exam-cockpit';
import { QuestionCard } from './question-card';
import { QuestionPalette } from './question-palette';
import { ReviewScreen } from './review-screen';

interface AnswersState {
  answers: Record<string, string>;
  saveState: SaveState;
  lastError: string | null;
}

type RunnerView = 'exam' | 'review';

/**
 * The in-progress exam screen (spec sections 69-72). Answers auto-save
 * (debounced PUT /exam-sessions/:id/answers) and the countdown is driven by
 * the server-assigned expectedEndAt; at zero the runner submits so the server
 * decides SUBMITTED vs TIME_EXPIRED. All decision-making stays server-side —
 * this is a thin, beautiful renderer with a palette + review checkpoint.
 */
export function ExamRunner({
  session,
  onFinished,
}: {
  session: ExamSessionDetail;
  onFinished: (result: SubmitResult) => void;
}) {
  const [answers, setAnswers] = useState<AnswersState>(() => ({
    answers: Object.fromEntries(session.answered.map((a) => [a.questionId, a.answer ?? ''])),
    saveState: 'idle',
    lastError: null,
  }));
  const [flagged, setFlagged] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(session.questions.map((q) => [q.id, false])),
  );
  const [view, setView] = useState<RunnerView>('exam');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(session.remainingSeconds);
  const [showInstructions, setShowInstructions] = useState(
    Boolean(session.exam.instructions && session.exam.instructions.trim().length > 0),
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);

  const submittedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const answersRef = useRef(answers.answers);
  answersRef.current = answers.answers;

  const doSubmit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const result = await api.post<SubmitResult>(`/exam-sessions/${session.id}/submit`);
      onFinished(result);
    } catch (err) {
      submittedRef.current = false;
      setSubmitting(false);
      setSubmitError(err instanceof ApiError ? err.message : 'Could not submit the examination.');
    }
  }, [session.id, onFinished]);

  useEffect(() => {
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          void doSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [doSubmit]);

  const persistAnswers = useCallback(async () => {
    const rows = Object.entries(answersRef.current).map(([questionId, answer]) => ({ questionId, answer }));
    if (rows.length === 0) return;
    setAnswers((prev) => ({ ...prev, saveState: 'saving', lastError: null }));
    try {
      await api.put(`/exam-sessions/${session.id}/answers`, { answers: rows });
      setAnswers((prev) => ({ ...prev, saveState: 'saved' }));
    } catch (err) {
      setAnswers((prev) => ({
        ...prev,
        saveState: 'error',
        lastError: err instanceof ApiError ? err.message : 'Could not save your answers.',
      }));
    }
  }, [session.id]);

  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => void persistAnswers(), 900);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [answers.answers, persistAnswers]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      void persistAnswers();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [persistAnswers]);

  useEffect(() => {
    mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [currentIndex, view]);

  const questions = session.questions;
  const current = questions[currentIndex];
  const answeredCount = questions.filter((q) => (answers.answers[q.id] ?? '').trim().length > 0).length;

  function setAnswer(questionId: string, value: string) {
    setAnswers((prev) => ({ ...prev, answers: { ...prev.answers, [questionId]: value }, saveState: 'idle' }));
  }

  function toggleFlag(questionId: string) {
    setFlagged((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  }

  const jumpTo = (index: number) => {
    setView('exam');
    setCurrentIndex(index);
  };

  const primaryLabel = view === 'review' ? 'Back to exam' : 'Review answers';
  const primaryAction = () =>
    view === 'review' ? setView('exam') : setView((v) => (v === 'exam' ? 'review' : 'exam'));

  return (
    <div className="min-h-screen">
      <ExamCockpit
        code={session.exam.code}
        name={session.exam.name}
        saveState={answers.saveState}
        lastError={answers.lastError}
        secondsLeft={secondsLeft}
        answered={answeredCount}
        total={questions.length}
        onPrimaryAction={primaryAction}
        primaryLabel={primaryLabel}
      />

      <div
        className="relative pb-16"
        style={{
          background:
            'radial-gradient(140% 120% at 50% 0%, rgba(18,58,92,0.55) 0%, rgba(8,35,57,0) 60%), linear-gradient(160deg, #051726 0%, #082339 45%, #0d2c48 100%)',
        }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -left-32 top-40 h-72 w-72 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.08) 0%, transparent 70%)' }}
        />

        <div className="relative mx-auto max-w-6xl px-4 pt-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-[264px_1fr]">
            <aside className="lg:sticky lg:top-40 lg:self-start">
              <QuestionPalette
                questions={questions}
                answers={answers.answers}
                flagged={flagged}
                currentIndex={currentIndex}
                onJump={jumpTo}
              />
              <p className="mt-3 text-center text-[11px] text-white/40">
                {view === 'exam' ? `Question ${currentIndex + 1} of ${questions.length}` : 'Reviewing your answers'}
              </p>
            </aside>

            <main ref={mainRef} className="scroll-mt-36 space-y-4">
              {submitError && (
                <p className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                  {submitError}
                </p>
              )}

              {showInstructions && (
                <div className="relative rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-white/85">
                  <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-accent mb-1">
                    Instructions
                  </p>
                  <p className="leading-relaxed">{session.exam.instructions}</p>
                  <button
                    onClick={() => setShowInstructions(false)}
                    aria-label="Dismiss instructions"
                    className="absolute right-3 top-3 rounded-md p-1 text-white/50 hover:text-white transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {view === 'exam' && current ? (
                <QuestionCard
                  question={current}
                  value={answers.answers[current.id]}
                  onChange={(value) => setAnswer(current.id, value)}
                  flagged={flagged[current.id] ?? false}
                  onToggleFlag={() => toggleFlag(current.id)}
                  index={currentIndex}
                  total={questions.length}
                  onPrev={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  onNext={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  onReview={() => setView('review')}
                />
              ) : (
                <ReviewScreen
                  questions={questions}
                  answers={answers.answers}
                  flagged={flagged}
                  onJump={jumpTo}
                  onBack={() => setView('exam')}
                  onConfirm={() => void doSubmit()}
                  submitting={submitting}
                />
              )}
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
