'use client';

import { Flag } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExamQuestion } from '@/lib/exam-types';

interface QuestionPaletteProps {
  questions: ExamQuestion[];
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  currentIndex: number;
  onJump: (index: number) => void;
}

/**
 * The numbered question navigation grid in the exam cockpit sidebar. One chip
 * per question, colour-coded by state (answered / flagged / unanswered) with
 * the current question ringed. Rides the navy cockpit background.
 */
export function QuestionPalette({ questions, answers, flagged, currentIndex, onJump }: QuestionPaletteProps) {
  const answeredCount = questions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;
  const flaggedCount = questions.filter((q) => flagged[q.id]).length;
  const pct = questions.length === 0 ? 0 : Math.round((answeredCount / questions.length) * 100);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Question palette</p>
        <p className="text-xs font-semibold text-white tabular-nums">
          {answeredCount}<span className="text-white/40"> / {questions.length}</span>
        </p>
      </div>

      <div className="mt-3 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{
            width: `${pct}%`,
            background: 'linear-gradient(90deg, #bd9e7f 0%, #34d399 100%)',
          }}
        />
      </div>

      <div className="mt-4 grid grid-cols-6 gap-1.5">
        {questions.map((q, i) => {
          const isAnswered = (answers[q.id] ?? '').trim().length > 0;
          const isFlagged = flagged[q.id];
          const isCurrent = i === currentIndex;
          return (
            <button
              key={q.id}
              onClick={() => onJump(i)}
              title={`Question ${q.questionNumber}${isAnswered ? ' (answered)' : ''}${isFlagged ? ' (flagged)' : ''}`}
              aria-label={`Go to question ${q.questionNumber}`}
              className={cn(
                'flex h-8 items-center justify-center rounded-lg text-xs font-semibold transition-all border',
                isCurrent && 'ring-2 ring-white bg-white/25 text-white border-transparent scale-105',
                !isCurrent && isAnswered && isFlagged && 'bg-amber-400/20 text-amber-200 border-amber-400/40 hover:bg-amber-400/30',
                !isCurrent && isAnswered && !isFlagged && 'bg-emerald-400/15 text-emerald-200 border-emerald-400/40 hover:bg-emerald-400/25',
                !isCurrent && !isAnswered && isFlagged && 'bg-white/5 text-amber-200 border-amber-400/40 hover:bg-amber-400/15',
                !isCurrent && !isAnswered && !isFlagged && 'bg-white/5 text-white/50 border-white/10 hover:bg-white/10 hover:text-white/85',
              )}
            >
              {isFlagged && !isAnswered ? <Flag className="h-3 w-3" /> : q.questionNumber}
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-1.5 text-[11px] text-white/50">
        <p className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm bg-emerald-400/70" /> Answered
        </p>
        <p className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm bg-amber-400/70" /> Flagged for review
          {flaggedCount > 0 && <span className="ml-auto tabular-nums text-amber-200">{flaggedCount}</span>}
        </p>
        <p className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm bg-white/20" /> Not answered
        </p>
      </div>
    </div>
  );
}
