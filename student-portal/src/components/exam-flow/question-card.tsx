'use client';

import { ArrowLeft, ArrowRight, Check, ChevronRight, Flag, ListChecks } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExamQuestion } from '@/lib/exam-types';

const MULTI_SEPARATOR = ',';

const TYPE_LABEL: Record<ExamQuestion['questionType'], string> = {
  SINGLE_CHOICE: 'Single choice',
  MULTIPLE_CHOICE: 'Multiple choice',
  TRUE_FALSE: 'True or false',
  SHORT_ANSWER: 'Short answer',
  ESSAY: 'Essay',
};

export function toAnswerKey(value: string): string {
  return value
    .split(MULTI_SEPARATOR)
    .map((k) => k.trim())
    .filter(Boolean)
    .sort()
    .join(MULTI_SEPARATOR);
}

export function toggleMulti(existing: string | undefined, key: string): string {
  const keys = existing ? existing.split(MULTI_SEPARATOR) : [];
  const next = keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
  return toAnswerKey(next.join(MULTI_SEPARATOR));
}

interface QuestionCardProps {
  question: ExamQuestion;
  value: string | undefined;
  onChange: (value: string) => void;
  flagged: boolean;
  onToggleFlag: () => void;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onReview: () => void;
}

/**
 * One question, full-width, in the exam cockpit. Renders the appropriate
 * control for each question type, a flag-for-review toggle and prev/next
 * navigation. Pure presentational component — the runner owns the answers.
 */
export function QuestionCard({
  question,
  value,
  onChange,
  flagged,
  onToggleFlag,
  index,
  total,
  onPrev,
  onNext,
  onReview,
}: QuestionCardProps) {
  const isLast = index === total - 1;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-5 py-3">
          <span className="font-mono text-xs font-bold text-primary">
            Q{question.questionNumber}
            <span className="text-muted-foreground"> / {total}</span>
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-foreground">
            {TYPE_LABEL[question.questionType]}
          </span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
            {question.marks} {question.marks === 1 ? 'mark' : 'marks'}
          </span>
          <div className="ml-auto">
            <button
              onClick={onToggleFlag}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all',
                flagged
                  ? 'border-amber-400/50 bg-amber-50 text-amber-700'
                  : 'border-border bg-background text-muted-foreground hover:border-amber-400/40 hover:text-amber-600',
              )}
              aria-pressed={flagged}
            >
              <Flag className={cn('h-3.5 w-3.5', flagged && 'fill-amber-500 text-amber-500')} />
              {flagged ? 'Flagged' : 'Flag for review'}
            </button>
          </div>
        </div>

        <div className="px-5 py-5">
          <p className="text-[17px] leading-relaxed font-medium text-foreground">{question.questionText}</p>

          <div className="mt-5">
            {question.questionType === 'SINGLE_CHOICE' && (
              <ChoiceOptions question={question} value={value} onChange={onChange} multi={false} />
            )}
            {question.questionType === 'MULTIPLE_CHOICE' && (
              <ChoiceOptions question={question} value={value} onChange={onChange} multi />
            )}
            {question.questionType === 'TRUE_FALSE' && <TrueFalseOptions value={value} onChange={onChange} />}
            {question.questionType === 'SHORT_ANSWER' && (
              <input
                type="text"
                value={value ?? ''}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Type your answer…"
                className="flex h-12 w-full rounded-xl border border-input bg-background px-4 text-[15px] shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            )}
            {question.questionType === 'ESSAY' && (
              <textarea
                value={value ?? ''}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Write your answer here…"
                rows={6}
                className="flex w-full resize-y rounded-xl border border-input bg-background px-4 py-3 text-[15px] leading-relaxed shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onPrev}
          disabled={index === 0}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground shadow-card transition-all hover:border-primary/30 disabled:opacity-40 disabled:hover:border-border"
        >
          <ArrowLeft className="h-4 w-4" /> Previous
        </button>
        <button
          onClick={onToggleFlag}
          className="hidden sm:inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-muted-foreground shadow-card transition-all hover:border-amber-400/40 hover:text-amber-600"
        >
          <Flag className={cn('h-4 w-4', flagged && 'fill-amber-500 text-amber-500')} />
          {flagged ? 'Unflag' : 'Flag'}
        </button>
        <div className="ml-auto">
          {isLast ? (
            <button
              onClick={onReview}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
            >
              Review answers <ListChecks className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={onNext}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
            >
              Next <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ChoiceOptions({
  question,
  value,
  onChange,
  multi,
}: {
  question: ExamQuestion;
  value: string | undefined;
  onChange: (value: string) => void;
  multi: boolean;
}) {
  const options = question.options ? Object.entries(question.options) : [];
  return (
    <div className="space-y-2.5">
      {options.map(([key, text]) => {
        const selected = multi ? (value ?? '').split(MULTI_SEPARATOR).includes(key) : value === key;
        return (
          <button
            key={key}
            onClick={() => (multi ? onChange(toggleMulti(value, key)) : onChange(key))}
            className={cn(
              'group flex w-full items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-all',
              selected
                ? 'border-primary/60 bg-primary/[0.06] shadow-card'
                : 'border-border bg-background hover:border-primary/40 hover:bg-primary/[0.03]',
            )}
          >
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold transition-all',
                multi ? 'rounded-md' : 'rounded-full',
                selected ? 'bg-primary text-primary-foreground shadow-card' : 'bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary',
              )}
            >
              {selected ? <Check className="h-4 w-4" /> : key}
            </span>
            <span className={cn('text-[15px]', selected ? 'font-medium text-foreground' : 'text-foreground/90')}>{text}</span>
          </button>
        );
      })}
      {multi && <p className="text-xs text-muted-foreground">Select all that apply.</p>}
    </div>
  );
}

function TrueFalseOptions({ value, onChange }: { value: string | undefined; onChange: (value: string) => void }) {
  const items = [
    { key: 'TRUE', label: 'True', hint: 'Statement is correct', icon: Check, accent: 'emerald' },
    { key: 'FALSE', label: 'False', hint: 'Statement is incorrect', icon: Check, accent: 'rose' },
  ] as const;
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {items.map(({ key, label, hint, icon: Icon, accent }) => {
        const selected = value === key;
        return (
          <button
            key={key}
            onClick={() => onChange(key)}
            className={cn(
              'group flex items-center gap-3 rounded-xl border px-4 py-4 text-left transition-all',
              selected
                ? accent === 'emerald'
                  ? 'border-emerald-500/60 bg-emerald-50'
                  : 'border-rose-500/60 bg-rose-50'
                : 'border-border bg-background hover:border-primary/40',
            )}
          >
            <span
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all',
                selected
                  ? accent === 'emerald'
                    ? 'bg-emerald-500 text-white shadow-card'
                    : 'bg-rose-500 text-white shadow-card'
                  : 'bg-muted text-muted-foreground group-hover:bg-primary/10',
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span>
              <span className={cn('block text-[15px] font-semibold', selected && accent === 'emerald' ? 'text-emerald-700' : selected ? 'text-rose-700' : 'text-foreground')}>
                {label}
              </span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
            <ChevronRight className={cn('ml-auto h-4 w-4', selected ? 'text-foreground' : 'text-muted-foreground/40')} />
          </button>
        );
      })}
    </div>
  );
}
