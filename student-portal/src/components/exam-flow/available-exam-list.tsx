'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CalendarClock, ClipboardList, Home as HomeIcon, Loader2, MapPin } from 'lucide-react';
import { api, ApiError } from '@/lib/api-client';
import { useCentreSessionStore } from '@/store/centre-session-store';
import type { AvailableExam, ExamSessionSummary } from '@/lib/exam-types';

const DEVICE_ID_STORAGE_KEY = 'miva-cbt-device-identifier';

function ExamStatusBadge({ label, tone }: { label: string; tone: 'active' | 'done' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
        tone === 'active' ? 'bg-sky-100 text-sky-700' : 'bg-muted text-muted-foreground'
      }`}
    >
      {label}
    </span>
  );
}

/**
 * The student-authenticated exam list inside the Exam Portal. Lists the exams
 * available to this student (GET /exam-access/available) with their per-period
 * writing mode (spec section 96.1). Two ways to start:
 *  - preference CENTRE  → start at the student's chosen CBT centre (requires a
 *    live centre session proving the browser's location);
 *  - preference HOME    → remote start from the student's own device
 *    (locationType REMOTE — no centre session needed).
 */
export function AvailableExamList() {
  const router = useRouter();
  const centre = useCentreSessionStore((s) => s.centre);

  const [exams, setExams] = useState<AvailableExam[] | null>(null);
  const [sessions, setSessions] = useState<ExamSessionSummary[]>([]);
  const [startingExamId, setStartingExamId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setExams(null);
    setError(null);
    Promise.all([
      api.get<AvailableExam[]>('/exam-access/available'),
      api.get<ExamSessionSummary[]>('/exam-sessions'),
    ])
      .then(([examData, sessionData]) => {
        if (cancelled) return;
        setExams(examData);
        setSessions(sessionData);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load examinations.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function startExam(exam: AvailableExam, atCentre: boolean) {
    setStartingExamId(exam.id);
    setError(null);
    try {
      const deviceIdentifier =
        typeof window !== 'undefined' ? window.localStorage.getItem(DEVICE_ID_STORAGE_KEY) : null;
      await api.post('/exam-sessions', {
        examId: exam.id,
        ...(atCentre ? { centreId: centre?.id } : {}),
        deviceIdentifier,
      });
      router.push(`/exams/${exam.id}${atCentre ? '?mode=cbt' : ''}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start this examination.');
      setStartingExamId(null);
    }
  }

  if (error) {
    return (
      <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
    );
  }

  if (!exams) {
    return (
      <div className="flex items-center justify-center py-10 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading examinations…
      </div>
    );
  }

  if (exams.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-card">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10">
          <ClipboardList className="h-5 w-5 text-primary" />
        </div>
        <p className="text-sm font-semibold text-foreground">No examinations scheduled</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Nothing is scheduled for you right now. Check back closer to your examination date.
        </p>
      </div>
    );
  }

  // Writing mode is per PERIOD: derive the current-period state once for the banner.
  const currentPeriod = exams.find((exam) => exam.selectionWindowOpen && exam.period)?.period ?? null;
  const currentMode = exams.find((exam) => exam.period?.id === currentPeriod?.id)?.preference ?? 'UNDECIDED';
  const currentSelection = exams.find((exam) => exam.selection)?.selection ?? null;

  return (
    <div className="space-y-3">
      {currentPeriod && currentMode === 'UNDECIDED' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/40 bg-amber-50 p-4">
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Where will you write {currentPeriod.name}?
            </p>
            <p className="text-xs text-amber-700 mt-0.5">
              Choose a CBT centre, or declare that you will write from home. One decision for every exam this period.
            </p>
          </div>
          <Link
            href="/student"
            className="ml-auto inline-flex h-9 items-center rounded-lg bg-amber-600 px-4 text-sm font-semibold text-white shadow-card transition-all hover:bg-amber-700"
          >
            Decide where to write <ArrowRight className="h-4 w-4 ml-1.5" />
          </Link>
        </div>
      )}

      {currentPeriod && currentMode === 'HOME' && (
        <div className="flex items-center gap-3 rounded-2xl border border-sky-300/40 bg-sky-50 p-4">
          <HomeIcon className="h-5 w-5 text-sky-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-sky-900">
              You declared you will write {currentPeriod.name} from home
            </p>
            <p className="text-xs text-sky-700 mt-0.5">
              Your exams will open on your device here when it is time. To change this, contact your platform administrator.
            </p>
          </div>
        </div>
      )}

      {currentSelection && (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-300/40 bg-emerald-50 p-4">
          <MapPin className="h-5 w-5 text-emerald-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-emerald-900">
              Your writing centre{currentPeriod ? ` for ${currentPeriod.name}` : ''}:{' '}
              {currentSelection.centre.name}, {currentSelection.centre.state}
            </p>
            <p className="text-xs text-emerald-700 mt-0.5">
              {currentSelection.source === 'SELF_SELECTED'
                ? 'Your choice applies to every exam this period. To change it, contact your platform administrator.'
                : 'Assigned by your platform administrator.'}
            </p>
          </div>
        </div>
      )}

      {exams.map((exam) => {
        const session = sessions.find((s) => s.exam.id === exam.id);
        const inProgress = session?.status === 'IN_PROGRESS';
        // The student's writing LOCATION is their per-period decision — the
        // exam's bypassCentreClearance flag only relaxes centre clearance, it
        // does not turn a centre-goer into a home-writer.
        const wantsCentre = exam.preference === 'CENTRE';
        const canStartRemote =
          exam.preference === 'HOME' || (exam.preference === 'UNDECIDED' && exam.bypassCentreClearance);
        const needsDecision = exam.preference === 'UNDECIDED' && exam.selectionWindowOpen && exam.periodId !== null;

        return (
          <div
            key={exam.id}
            className="group rounded-2xl border border-border bg-card p-5 shadow-card transition-all hover:shadow-elevated hover:border-primary/30"
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-primary">
                {exam.code}
              </span>
              {inProgress && <ExamStatusBadge label="In progress" tone="active" />}
              {session?.status === 'SUBMITTED' && <ExamStatusBadge label="Completed" tone="done" />}
            </div>

            <p className="mt-2 text-base font-semibold text-foreground">{exam.name}</p>

            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5" />
                {new Date(exam.scheduledStartAt).toLocaleString('en-NG', {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
              <span className="tabular-nums">{Math.round(exam.durationSeconds / 60)} min</span>
              <span className="tabular-nums">{exam.questionCount} questions</span>
            </p>

            <div className="mt-4 flex items-center gap-3 flex-wrap border-t border-border/70 pt-3.5">
              {exam.preference === 'HOME' ? (
                <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                  <HomeIcon className="h-3.5 w-3.5 text-sky-500" />
                  <span className="font-medium text-foreground">Writing from home</span>
                </p>
              ) : exam.selection ? (
                <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-accent" />
                  <span className="font-medium text-foreground">{exam.selection.centre.name}</span>,{' '}
                  {exam.selection.centre.state}
                  {inProgress ? '' : exam.selection.source === 'SELF_SELECTED' ? ' (you)' : ' (assigned)'}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-amber-500" />
                  {needsDecision
                    ? 'You have not chosen where to write yet.'
                    : exam.bypassCentreClearance
                      ? 'Open to write from any location.'
                      : 'No writing choice recorded for this period.'}
                </p>
              )}

              <div className="ml-auto flex items-center gap-2">
                {inProgress && (
                  <Link
                    href={`/exams/${exam.id}?mode=${centre ? 'cbt' : 'personal'}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90"
                  >
                    Continue <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
                {!inProgress && needsDecision && (
                  <Link
                    href="/student"
                    className="inline-flex h-9 items-center rounded-lg border border-primary/40 px-4 text-sm font-semibold text-primary transition-all hover:bg-primary/10"
                  >
                    Choose where to write
                  </Link>
                )}
                {!inProgress && !needsDecision && exam.status !== 'LIVE' && (
                  <span className="inline-flex h-9 items-center px-2 text-xs font-medium text-muted-foreground">
                    Not yet open
                  </span>
                )}
                {!inProgress && !needsDecision && exam.status === 'LIVE' && (wantsCentre || canStartRemote) && (
                  <button
                    onClick={() => {
                      if (wantsCentre && centre) startExam(exam, true);
                      else if (wantsCentre) router.push('/centre-auth');
                      else startExam(exam, false);
                    }}
                    disabled={startingExamId === exam.id}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-card transition-all hover:bg-primary/90 disabled:opacity-60"
                  >
                    {startingExamId === exam.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    {wantsCentre && centre
                      ? 'Write this exam'
                      : wantsCentre
                        ? 'Authenticate at a centre'
                        : exam.preference === 'HOME'
                          ? 'Start at home'
                          : 'Start exam'}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
