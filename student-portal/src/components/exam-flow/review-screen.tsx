'use client';

import { useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Flag, Loader2, Send } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExamQuestion } from '@/lib/exam-types';

interface ReviewScreenProps {
  questions: ExamQuestion[];
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  onJump: (index: number) => void;
  onBack: () => void;
  onConfirm: () => void;
  submitting: boolean;
}

/**
 * The pre-submit checkpoint (spec section 72 — submission is final). Shows a
 * complete status grid of every question with answered/flagged state and
 * forces an explicit confirmation before the runner submits.
 */
export function ReviewScreen({ questions, answers, flagged, onJump, onBack, onConfirm, submitting }: ReviewScreenProps) {
  const [confirming, setConfirming] = useState(false);

  const answered = questions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;
  const flaggedCount = questions.filter((q) => flagged[q.id]).length;
  const unanswered = questions.length - answered;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-border bg-muted/40 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
            <Check className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="text-base font-bold text-foreground">Review before you submit</h2>
            <p className="text-xs text-muted-foreground">
              {answered} answered{flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ''}
              {unanswered > 0 ? ` · ${unanswered} unanswered` : ''}
            </p>
          </div>
        </div>

        <div className="p-5">
          <div className="grid grid-cols-3 gap-3">
            <SummaryTile label="Answered" value={answered} total={questions.length} tone="emerald" />
            <SummaryTile label="Flagged" value={flaggedCount} total={null} tone="amber" />
            <SummaryTile label="Unanswered" value={unanswered} total={null} tone={unanswered > 0 ? 'rose' : 'muted'} />
          </div>

          <p className="mt-5 mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Tap a question to jump back
          </p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {questions.map((q, i) => {
              const isAnswered = (answers[q.id] ?? '').trim().length > 0;
              const isFlagged = flagged[q.id];
              return (
                <button
                  key={q.id}
                  onClick={() => onJump(i)}
                  className={cn(
                    'relative flex h-11 items-center justify-center rounded-xl border text-xs font-semibold transition-all',
                    isAnswered && !isFlagged && 'border-emerald-400/40 bg-emerald-50 text-emerald-700 hover:border-emerald-500',
                    isFlagged && 'border-amber-400/40 bg-amber-50 text-amber-700 hover:border-amber-500',
                    !isAnswered && !isFlagged && 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary',
                  )}
                >
                  {q.questionNumber}
                  {isFlagged && (
                    <Flag className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 fill-amber-500 text-white drop-shadow" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {unanswered > 0 && !confirming && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <p>
            You have <strong>{unanswered}</strong> unanswered {unanswered === 1 ? 'question' : 'questions'}. Unanswered
            questions score zero — go back and review them if you wish.
          </p>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          onClick={onBack}
          disabled={submitting}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground shadow-card transition-all hover:border-primary/30 disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" /> Back to exam
        </button>
        <div className="ml-auto">
          {confirming ? (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2">
              <span className="text-xs font-medium text-destructive">Submit for marking? This is final.</span>
              <button
                onClick={onConfirm}
                disabled={submitting}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-destructive px-3 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Confirm
              </button>
              <button
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirming(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
            >
              Submit examination <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number | null;
  tone: 'emerald' | 'amber' | 'rose' | 'muted';
}) {
  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-3 text-center',
        tone === 'emerald' && 'border-emerald-200 bg-emerald-50',
        tone === 'amber' && 'border-amber-200 bg-amber-50',
        tone === 'rose' && 'border-rose-200 bg-rose-50',
        tone === 'muted' && 'border-border bg-background',
      )}
    >
      <p className="text-2xl font-bold tabular-nums text-foreground">
        {value}
        {total !== null && <span className="text-sm font-medium text-muted-foreground"> / {total}</span>}
      </p>
      <p className="mt-0.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
    </div>
  );
}
