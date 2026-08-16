'use client';

import { AlertTriangle, Check, Clock3, GraduationCap, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface ExamCockpitProps {
  code: string;
  name: string;
  saveState: SaveState;
  lastError: string | null;
  secondsLeft: number;
  answered: number;
  total: number;
  onPrimaryAction: () => void;
  primaryLabel: string;
}

/**
 * The navy gradient exam header — exam identity, live autosave status, the
 * countdown pill and a progress bar. The one piece every student watches
 * during an examination, so it gets the hero-card treatment.
 */
export function ExamCockpit({
  code,
  name,
  saveState,
  lastError,
  secondsLeft,
  answered,
  total,
  onPrimaryAction,
  primaryLabel,
}: ExamCockpitProps) {
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const warn = secondsLeft <= 300;
  const low = secondsLeft <= 60;
  const pct = total === 0 ? 0 : Math.round((answered / total) * 100);

  return (
    <header
      className="sticky top-0 z-30 overflow-hidden"
      style={{
        background:
          'radial-gradient(120% 160% at 100% 0%, rgba(189,158,127,0.18) 0%, rgba(189,158,127,0) 55%), linear-gradient(160deg, #0d2c48 0%, #082339 60%, #051726 100%)',
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.16) 0%, transparent 70%)' }}
      />
      <div className="relative mx-auto max-w-6xl px-4 lg:px-8">
        <div className="flex items-center gap-3 py-3.5">
          <div className="hidden sm:flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 border border-accent/25 flex-shrink-0">
            <GraduationCap className="h-5 w-5 text-accent" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent">{code}</p>
            <p className="text-sm font-semibold text-white truncate">{name}</p>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {saveState === 'saving' && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-white/60">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving
              </span>
            )}
            {saveState === 'saved' && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-300">
                <Check className="h-3.5 w-3.5" /> Saved
              </span>
            )}
            {saveState === 'error' && (
              <span
                className="inline-flex items-center gap-1.5 text-xs text-rose-300"
                title={lastError ?? undefined}
              >
                <AlertTriangle className="h-3.5 w-3.5" /> Save failed
              </span>
            )}

            <div
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-sm font-bold tabular-nums transition-all',
                low
                  ? 'bg-destructive text-white animate-pulse'
                  : warn
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-accent/15 border border-accent/30 text-accent',
              )}
            >
              <Clock3 className="h-4 w-4" />
              {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
            </div>

            <button
              onClick={onPrimaryAction}
              className={cn(
                'hidden sm:inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold transition-all',
                primaryLabel === 'Back to exam'
                  ? 'border border-white/20 text-white/80 hover:bg-white/10 hover:text-white'
                  : 'bg-accent text-accent-foreground hover:brightness-105',
              )}
            >
              {primaryLabel}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 pb-3.5">
          <span className="hidden sm:block text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Progress</span>
          <div className="h-1.5 flex-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${pct}%`,
                background: 'linear-gradient(90deg, #bd9e7f 0%, #34d399 100%)',
              }}
            />
          </div>
          <span className="text-xs text-white/70 tabular-nums">
            {answered}<span className="text-white/40">/{total}</span>
          </span>
          <button
            onClick={onPrimaryAction}
            className="sm:hidden inline-flex h-9 items-center rounded-lg bg-accent px-3 text-xs font-bold text-accent-foreground"
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
