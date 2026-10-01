'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Home as HomeIcon,
  Loader2,
  LogOut,
  MapPin,
  MonitorPlay,
  UserRound,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api-client';
import { useCentreSessionStore } from '@/store/centre-session-store';
import { useStudentSessionStore } from '@/store/student-session-store';
import type { AvailableExam, ExamPeriod, PeriodWritingStatus } from '@/lib/exam-types';

/**
 * The student's personal dashboard (the "Student login" surface). Shows the
 * pending tasks from the product direction:
 *  - "Where will you write?" → choose a CBT centre (POST /students/me/selections
 *    via /select-centre) or declare write-from-home (POST /students/me/preference).
 *  - Once a decision is made (or the period has none left to make), a button
 *    into the Exam Portal appears when there are examinations to write.
 */
export function StudentDashboard() {
  const router = useRouter();
  const student = useStudentSessionStore((s) => s.student);
  const isAuthenticated = useStudentSessionStore((s) => s.isAuthenticated);
  const hydrated = useStudentSessionStore((s) => s.hydrated);
  const clearStudent = useStudentSessionStore((s) => s.clearSession);
  const clearCentre = useCentreSessionStore((s) => s.clearSession);

  const [period, setPeriod] = useState<ExamPeriod | null>(null);
  const [status, setStatus] = useState<PeriodWritingStatus | null>(null);
  const [examTime, setExamTime] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [homeOpen, setHomeOpen] = useState(false);
  const [homeNote, setHomeNote] = useState('');
  const [declaring, setDeclaring] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    if (!isAuthenticated) {
      router.replace('/student-login');
      return;
    }
  }, [hydrated, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    (async () => {
      try {
        const [available, current] = await Promise.all([
          api.get<AvailableExam[]>('/exam-access/available'),
          api.get<ExamPeriod>('/exam-periods/current').catch((err: unknown) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          }),
        ]);
        if (cancelled) return;
        setExamTime(available.length > 0);
        setPeriod(current);
        if (current) {
          const periodStatus = await api.get<PeriodWritingStatus>(`/students/me/selections/${current.id}`);
          if (!cancelled) setStatus(periodStatus);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load your dashboard.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  async function declareHome(e: React.FormEvent) {
    e.preventDefault();
    if (!period) return;
    setDeclaring(true);
    setActionError(null);
    try {
      await api.post('/students/me/preference', { periodId: period.id, note: homeNote.trim() || undefined });
      const periodStatus = await api.get<PeriodWritingStatus>(`/students/me/selections/${period.id}`);
      setStatus(periodStatus);
      setHomeOpen(false);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not save your decision.');
    } finally {
      setDeclaring(false);
    }
  }

  async function signOut() {
    await api.signOutEverywhere();
    clearStudent();
    clearCentre();
    router.push('/');
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading your dashboard…
      </div>
    );
  }

  const mode = status?.mode ?? 'UNDECIDED';
  const windowOpen = status?.windowOpen ?? false;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
          <button
            onClick={signOut}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-destructive transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>

        <div className="mb-8">
          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-accent">Student login</span>
          <h1 className="mt-1 text-2xl font-bold text-foreground tracking-tight">
            {student ? `Welcome, ${student.name.split(' ')[0]}` : 'Your dashboard'}
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            {student
              ? `Signed in as ${student.name} (${student.studentIdentifier}).`
              : 'Sign in to see your pending tasks.'}
          </p>
        </div>

        {error && (
          <p className="mb-6 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
        )}

        <section className="mb-6">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">Pending tasks</h2>

          {!period && (
            <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-card">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10">
                <ClipboardList className="h-5 w-5 text-primary" />
              </div>
              <p className="text-sm font-semibold text-foreground">No examinations scheduled yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                When an exam period opens, you will see tasks here — like choosing where you will write.
              </p>
            </div>
          )}

          {period && mode === 'UNDECIDED' && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Exam period</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{period.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {new Date(period.startsAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })} –{' '}
                {new Date(period.endsAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>

              {windowOpen ? (
                <div className="mt-4">
                  <p className="text-sm font-semibold text-foreground">Where will you write?</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    One decision for every exam in this period. It stays the same unless an administrator changes it.
                  </p>

                  <div className="mt-4 space-y-3">
                    <button
                      onClick={() => router.push('/select-centre')}
                      className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/50"
                    >
                      <div className="h-9 w-9 flex-shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                        <MapPin className="h-4 w-4 text-primary" />
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-foreground">Choose a CBT centre</span>
                        <span className="block text-xs text-muted-foreground mt-0.5">
                          Pick an authorised MIVA centre near you and write there.
                        </span>
                      </span>
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    </button>

                    {homeOpen ? (
                      <form onSubmit={declareHome} className="space-y-3 rounded-xl border border-border bg-background p-4">
                        <div className="space-y-1.5">
                          <label htmlFor="homeNote" className="text-sm font-medium text-foreground">
                            Write from home
                          </label>
                          <textarea
                            id="homeNote"
                            rows={2}
                            value={homeNote}
                            onChange={(e) => setHomeNote(e.target.value)}
                            placeholder="Optional note (e.g. medical grounds, distance)…"
                            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </div>
                        {actionError && (
                          <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{actionError}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setHomeOpen(false)}
                            className="inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={declaring}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white shadow-card transition-all hover:bg-sky-700 disabled:opacity-60"
                          >
                            {declaring && <Loader2 className="h-4 w-4 animate-spin" />}
                            Confirm — I will write from home
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        onClick={() => setHomeOpen(true)}
                        className="flex w-full items-center gap-3 rounded-xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/50"
                      >
                        <div className="h-9 w-9 flex-shrink-0 rounded-lg bg-sky-100 flex items-center justify-center">
                          <HomeIcon className="h-4 w-4 text-sky-700" />
                        </div>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-foreground">Write from home</span>
                          <span className="block text-xs text-muted-foreground mt-0.5">
                            Write your exams on this device. Your exams will open here when it is time.
                          </span>
                        </span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-4 rounded-lg border border-amber-300/40 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  The decision window for this period is closed. Contact your platform administrator if you have not
                  chosen where to write.
                </p>
              )}
            </div>
          )}

          {period && mode === 'CENTRE' && (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-300/40 bg-emerald-50 p-5">
              <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-emerald-100 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-emerald-900">You will write at a CBT centre</p>
                <p className="mt-0.5 text-sm text-emerald-800">
                  {status?.selection?.centre.name}, {status?.selection?.centre.state}
                </p>
                <p className="mt-0.5 text-xs text-emerald-700">
                  {status?.selection?.source === 'SELF_SELECTED'
                    ? 'Your choice applies to every exam this period. To change it, contact your platform administrator.'
                    : 'Assigned by your platform administrator.'}
                </p>
              </div>
            </div>
          )}

          {period && mode === 'HOME' && (
            <div className="flex items-start gap-3 rounded-2xl border border-sky-300/40 bg-sky-50 p-5">
              <div className="h-10 w-10 flex-shrink-0 rounded-lg bg-sky-100 flex items-center justify-center">
                <HomeIcon className="h-5 w-5 text-sky-600" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-sky-900">
                  You declared you will write {period.name} from home
                </p>
                <p className="mt-0.5 text-xs text-sky-700">
                  {status?.homePreference?.note && `Note: ${status.homePreference.note}`}
                  {status?.homePreference?.note ? ' ' : ''}Your exams will open on this device when it is time. To change
                  this, contact your platform administrator.
                </p>
              </div>
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">Exam time</h2>
          {examTime ? (
            <div
              className="overflow-hidden rounded-2xl shadow-elevated"
              style={{
                background:
                  'radial-gradient(120% 160% at 100% 0%, rgba(189,158,127,0.16) 0%, rgba(189,158,127,0) 55%), linear-gradient(160deg, #0d2c48 0%, #082339 60%, #051726 100%)',
              }}
            >
              <div className="p-6">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 flex-shrink-0 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center">
                    <MonitorPlay className="h-5 w-5 text-accent" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Examinations are available</p>
                    <p className="text-xs text-white/50 mt-0.5">It is time to write. Head to the exam portal to start.</p>
                  </div>
                </div>
                <Link
                  href="/exam-portal"
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-foreground shadow-card transition-all hover:brightness-105"
                >
                  Open the exam portal <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-5 text-center shadow-card">
              <UserRound className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-semibold text-foreground">Nothing to write yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                The exam portal button will appear here when your examinations open.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
