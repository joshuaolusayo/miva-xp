'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, Loader2, LogOut, MonitorPlay, MonitorSmartphone, ShieldAlert, UserRound } from 'lucide-react';
import { api } from '@/lib/api-client';
import { useCentreSessionStore } from '@/store/centre-session-store';
import { useStudentSessionStore } from '@/store/student-session-store';
import { useDeviceConnection, type DeviceConnectionStatus } from '@/hooks/use-device-connection';
import { CentreExamList } from '@/components/exam-flow/centre-exam-list';
import { AvailableExamList } from '@/components/exam-flow/available-exam-list';

const STATUS_COPY: Record<DeviceConnectionStatus, { label: string; className: string; icon: React.ElementType }> = {
  idle: { label: 'Not connected', className: 'text-white/50', icon: MonitorSmartphone },
  connecting: { label: 'Connecting…', className: 'text-white/60', icon: Loader2 },
  connected: { label: 'Connected', className: 'text-emerald-300', icon: CheckCircle2 },
  blocked: { label: 'Blocked', className: 'text-rose-300', icon: ShieldAlert },
  error: { label: 'Connection error', className: 'text-rose-300', icon: ShieldAlert },
};

/**
 * The Exam Portal — the day-of writing surface (distinct from the student's
 * personal "Student login" dashboard). Routes by principal:
 *  - CBT centre authenticated → the centre exam list with the per-exam
 *    student sign-in panel (spec section 96.2).
 *  - Student authenticated → their available examinations (centre or remote
 *    start depending on their per-period writing preference).
 *  - Neither → an entry choice: student or CBT centre.
 */
export function ExamPortalEntry() {
  const router = useRouter();
  const centre = useCentreSessionStore((s) => s.centre);
  const clearCentre = useCentreSessionStore((s) => s.clearSession);
  const student = useStudentSessionStore((s) => s.student);
  const clearStudent = useStudentSessionStore((s) => s.clearSession);

  const centreHydrated = useCentreSessionStore((s) => s.hydrated);
  const studentHydrated = useStudentSessionStore((s) => s.hydrated);
  const hydrated = centreHydrated && studentHydrated;

  const { status, error: deviceError } = useDeviceConnection();
  const copy = STATUS_COPY[status];
  const Icon = copy.icon;

  // Two different actions, depending on WHO is signing out:
  //  - the CBT centre signs out → the exam session at this kiosk is over, so
  //    both the centre AND any candidate on it are signed out;
  //  - a student signs out → only the student goes; the centre stays signed in
  //    so the next candidate can start.
  async function signOutCentre() {
    await api.signOutEverywhere();
    clearCentre();
    clearStudent();
    router.push('/');
  }

  async function signOutStudent() {
    await api.signOutStudent();
    clearStudent();
    if (!centre) router.push('/');
  }

  // Header button: the centre's sign-out when a centre is signed in, else the student's.
  const headerSignOut = centre ? signOutCentre : signOutStudent;
  const headerSignOutLabel = centre ? 'Sign out centre' : 'Sign out';
  // Identity-bar button: the student's sign-out when a student is signed in.
  const barSignOut = student ? signOutStudent : signOutCentre;
  const barSignOutLabel = student && centre ? 'Sign out student' : 'Sign out';

  // Wait for the page-load session restore (SessionHydrator) before choosing
  // what to show — otherwise a signed-in user briefly sees the "who is signing
  // in?" choices on every refresh and thinks they were logged out.
  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-navy text-white/60">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Restoring your session…
      </div>
    );
  }

  return (
    <div
      className="min-h-screen relative overflow-x-clip"
      style={{
        background:
          'radial-gradient(140% 120% at 50% 0%, rgba(18,58,92,0.45) 0%, rgba(8,35,57,0) 55%), linear-gradient(160deg, #051726 0%, #082339 45%, #0d2c48 100%)',
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(189,158,127,0.12) 0%, transparent 70%)' }}
      />

      <div className="relative px-4 pt-6 pb-10">
        <div className="mx-auto w-full max-w-2xl">
          <div className="flex items-center justify-between mb-6">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white transition-colors">
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Link>
            {(centre || student) && (
              <button
                onClick={headerSignOut}
                className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-rose-300 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" /> {headerSignOutLabel}
              </button>
            )}
          </div>

          <div className="mb-6">
            <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-accent">
              {centre ? 'CBT centre' : student ? 'Student' : 'Exam portal'}
            </span>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {centre ? 'Centre exam list' : student ? 'Available examinations' : 'Exam Portal'}
            </h1>
            <p className="text-sm text-white/50 mt-1.5 break-words">
              {student
                ? `Signed in as ${student.name} (${student.studentIdentifier}).`
                : centre
                  ? `Centre ${centre.centreId} — ${centre.name}.`
                  : 'Students and CBT centres write examinations here.'}
            </p>
          </div>

          {centre && (
            <div
              className="mb-6 flex flex-col items-start gap-1 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5 backdrop-blur"
            >
              <p className="text-xs text-white/50 break-words max-w-full">
                Centre: <span className="font-mono text-white/85">{centre.centreId}</span> — {centre.name}
              </p>
              <div className={`flex items-center gap-1.5 text-sm font-medium ${copy.className}`}>
                <Icon className={`h-4 w-4 ${status === 'connecting' ? 'animate-spin' : ''}`} />
                {copy.label}
              </div>
              {deviceError && <p className="text-xs text-rose-300 max-w-xs">{deviceError}</p>}
            </div>
          )}

          {(centre || student) && (
            <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {student && (
                  <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-white/85">
                    <UserRound className="h-4 w-4 shrink-0 text-accent" />
                    <span className="min-w-0 break-words font-semibold">{student.name}</span>
                    <span className="min-w-0 break-all font-mono text-xs text-white/50">{student.studentIdentifier}</span>
                  </span>
                )}
                {centre && (
                  <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 text-white/85">
                    <MonitorSmartphone className="h-4 w-4 shrink-0 text-accent" />
                    <span className="min-w-0 break-all font-mono font-semibold">{centre.centreId}</span>
                    <span className="hidden min-w-0 break-words text-white/50 sm:inline">{centre.name}</span>
                  </span>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
                  {!centre && (
                    <Link
                      href="/centre-auth"
                      className="inline-flex items-center gap-1.5 font-semibold text-accent transition-colors hover:text-accent/80"
                    >
                      <MonitorSmartphone className="h-4 w-4" /> Sign in as a CBT centre
                    </Link>
                  )}
                  {!student && (
                    <Link
                      href="/student-login?next=/exam-portal"
                      className="inline-flex items-center gap-1.5 font-semibold text-accent transition-colors hover:text-accent/80"
                    >
                      <UserRound className="h-4 w-4" /> Sign in as a student
                    </Link>
                  )}
                  <button
                    onClick={barSignOut}
                    className="inline-flex items-center gap-1.5 font-semibold text-white/50 transition-colors hover:text-rose-300"
                  >
                    <LogOut className="h-4 w-4" /> {barSignOutLabel}
                  </button>
                </div>
              </div>
            </div>
          )}

          {student || centre ? (
            <div className="rounded-2xl bg-card p-5 shadow-elevated">
              <div className="mb-4 flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ClipboardList className="h-4 w-4 text-primary" />
                </div>
                <p className="text-sm font-bold text-foreground">
                  {centre ? 'Exams at this centre' : 'Your examinations'}
                </p>
              </div>
              {student ? (
                <AvailableExamList />
              ) : (
                <CentreExamList centreId={centre!.id} />
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-6 text-center backdrop-blur"
              >
                <div className="h-11 w-11 flex items-center justify-center rounded-xl bg-accent/15 border border-accent/25">
                  <MonitorPlay className="h-5 w-5 text-accent" />
                </div>
                <p className="text-sm font-semibold text-white">Who is signing in?</p>
                <p className="text-xs text-white/50 max-w-xs">
                  Students write with their Matric Number. CBT centres authenticate to prepare the platform for their candidates.
                </p>
              </div>

              <Link
                href="/student-login?next=/exam-portal"
                className="flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left backdrop-blur transition-all hover:border-accent/40 hover:bg-white/[0.07]"
              >
                <div className="h-10 w-10 flex-shrink-0 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center">
                  <UserRound className="h-5 w-5 text-accent" />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white">I am a student</span>
                  <span className="block text-sm text-white/50 mt-0.5">Sign in with your Matric Number and password.</span>
                </span>
                <ArrowRight className="h-4 w-4 text-white/30" />
              </Link>
              <Link
                href="/centre-auth"
                className="flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left backdrop-blur transition-all hover:border-accent/40 hover:bg-white/[0.07]"
              >
                <div className="h-10 w-10 flex-shrink-0 rounded-xl bg-accent/15 border border-accent/25 flex items-center justify-center">
                  <MonitorSmartphone className="h-5 w-5 text-accent" />
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white">I am a CBT centre</span>
                  <span className="block text-sm text-white/50 mt-0.5">Authenticate with your Centre ID and password.</span>
                </span>
                <ArrowRight className="h-4 w-4 text-white/30" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
