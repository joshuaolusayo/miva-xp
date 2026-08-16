'use client';

import { useRouter } from 'next/navigation';
import { GraduationCap, MonitorPlay, ArrowRight, ShieldCheck, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

function OptionCard({
  icon: Icon,
  title,
  description,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group w-full flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left backdrop-blur transition-all',
        'hover:border-accent/40 hover:bg-white/[0.07] hover:shadow-elevated',
      )}
    >
      <div className="h-11 w-11 flex-shrink-0 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center group-hover:bg-accent transition-colors">
        <Icon className="h-5 w-5 text-accent group-hover:text-accent-foreground transition-colors" />
      </div>
      <div className="flex-1">
        <p className="font-semibold text-white">{title}</p>
        <p className="text-sm text-white/50 mt-0.5">{description}</p>
      </div>
      <ArrowRight className="h-4 w-4 text-white/30 group-hover:text-accent group-hover:translate-x-0.5 transition-all flex-shrink-0" />
    </button>
  );
}

/**
 * Student app entry page — two distinct surfaces (per the product direction):
 *  - "Student login": the student's personal dashboard (pending tasks — where
 *    they'll write — then a button into the exam portal when it's exam time).
 *  - "Exam portal": the day-of writing surface for both students and CBT
 *    centres.
 */
export function EntryOptions() {
  const router = useRouter();

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden"
      style={{
        background:
          'radial-gradient(130% 120% at 50% 0%, rgba(18,58,92,0.5) 0%, rgba(8,35,57,0) 65%), linear-gradient(160deg, #051726 0%, #082339 55%, #0d2c48 100%)',
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.14) 0%, transparent 70%)' }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 bottom-16 h-64 w-64 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.08) 0%, transparent 70%)' }}
      />

      <div className="relative w-full max-w-lg">
        <div className="flex flex-col items-center text-center mb-10">
          <div
            className="h-14 w-14 flex items-center justify-center rounded-2xl mb-4"
            style={{ background: 'rgba(189,158,127,0.12)', border: '1px solid rgba(189,158,127,0.3)' }}
          >
            <GraduationCap className="h-7 w-7 text-accent" />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-accent mb-2">
            MIVA University · Secure CBT
          </span>
          <h1 className="text-2xl font-bold text-white tracking-tight">Student App</h1>
          <p className="text-sm text-white/50 mt-2 max-w-sm leading-relaxed">
            Sign in for your personal exam tasks, or go straight to the exam portal when it is time to write.
          </p>
        </div>

        <div className="space-y-3">
          <OptionCard
            icon={UserRound}
            title="Student login"
            description="See your pending tasks — choose a writing centre or write from home — and get to your examinations."
            onClick={() => router.push('/student-login')}
          />
          <OptionCard
            icon={MonitorPlay}
            title="Exam portal"
            description="Students and CBT centres write examinations here when exam time arrives."
            onClick={() => router.push('/exam-portal')}
          />
        </div>

        <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-xs text-white/40">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
          Encrypted, monitored, and fully auditable.
        </p>
      </div>
    </div>
  );
}
