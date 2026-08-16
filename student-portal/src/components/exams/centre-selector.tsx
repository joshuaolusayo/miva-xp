'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api-client';
import { useStudentSessionStore } from '@/store/student-session-store';
import type { ExamPeriod, StudentCentreOption } from '@/lib/exam-types';

interface SelectionResponse {
  periodId: string;
  selection: {
    id: string;
    centreId: string;
    source: 'SELF_SELECTED' | 'ADMIN_REASSIGNED';
    centre: { id: string; centreId: string; name: string; city: string; state: string };
  } | null;
  windowOpen: boolean;
}

/**
 * Self-service centre selection (spec section 96.1): a student picks ONE
 * writing centre per exam period (the choice applies to every exam in that
 * period and only an admin can change it). Loads the current period, then
 * lets the student pick a state → ACTIVE CBT centre and records the choice
 * (POST /students/me/selections). The server rejects the write if the period
 * has ended or the student was already reassigned by an admin.
 */
export function CentreSelector() {
  const router = useRouter();
  const isAuthenticated = useStudentSessionStore((s) => s.isAuthenticated);

  const [period, setPeriod] = useState<ExamPeriod | null>(null);
  const [existingSelection, setExistingSelection] = useState<SelectionResponse['selection'] | null>(null);
  const [centres, setCentres] = useState<StudentCentreOption[] | null>(null);
  const [state, setState] = useState('');
  const [selectedCentreId, setSelectedCentreId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated) {
      router.replace('/student-login');
      return;
    }

    (async () => {
      try {
        const current = await api.get<ExamPeriod>('/exam-periods/current');
        if (cancelled) return;
        setPeriod(current);
        const [selectionRes, centreData] = await Promise.all([
          api.get<SelectionResponse>(`/students/me/selections/${current.id}`),
          api.get<StudentCentreOption[]>('/exam-access/centres'),
        ]);
        if (cancelled) return;
        setExistingSelection(selectionRes.selection);
        setCentres(centreData);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load the centre selection window.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, router]);

  const states = useMemo(() => {
    if (!centres) return [];
    return [...new Set(centres.map((c) => c.state))].sort();
  }, [centres]);

  const visible = useMemo(() => {
    if (!centres || !state) return [];
    return centres.filter((c) => c.state === state).sort((a, b) => a.city.localeCompare(b.city));
  }, [centres, state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!period || !selectedCentreId) {
      setError('Choose a centre to continue.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.post('/students/me/selections', { periodId: period.id, centreId: selectedCentreId });
      router.push('/student');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your selection.');
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <Link href="/student" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to your tasks
        </Link>

        <h1 className="text-lg font-bold text-foreground">Choose your examination centre</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Pick the state you will write in, then the authorised CBT centre nearest to you. Your choice applies to every
          exam in this period and only an administrator can change it.
        </p>

        {!period && !error && (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading…
          </div>
        )}

        {error && (
          <p className="mt-6 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
        )}

        {period && existingSelection && (
          <div className="mt-6 rounded-2xl border border-emerald-300/40 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-900">
              You are already set to write at {existingSelection.centre.name}, {existingSelection.centre.state}
            </p>
            <p className="text-xs text-emerald-700 mt-0.5">
              {existingSelection.source === 'SELF_SELECTED'
                ? 'This applies to every exam in this period. To change it, contact your platform administrator.'
                : 'This centre was assigned by your platform administrator.'}
            </p>
          </div>
        )}

        {period && !existingSelection && (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Exam period</p>
              <p className="text-sm font-semibold text-foreground mt-0.5">{period.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {new Date(period.startsAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
                {' – '}
                {new Date(period.endsAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="state" className="text-sm font-medium text-foreground">
                State
              </label>
              <select
                id="state"
                value={state}
                onChange={(e) => {
                  setState(e.target.value);
                  setSelectedCentreId('');
                }}
                className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Select a state…</option>
                {states.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {state && visible.length > 0 && (
              <div className="space-y-2">
                {visible.map((c) => {
                  const selected = selectedCentreId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCentreId(c.id)}
                      className={cn(
                        'w-full flex items-center gap-3 rounded-xl border p-4 text-left transition-colors',
                        selected ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/40',
                      )}
                    >
                      <MapPin className={cn('h-4 w-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')} />
                      <span className="min-w-0">
                        <span className="block font-semibold text-foreground text-sm">{c.name}</span>
                        <span className="block text-xs text-muted-foreground mt-0.5">
                          {c.city}, {c.state} · <span className="font-mono">{c.centreId}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {state && visible.length === 0 && (
              <p className="text-sm text-muted-foreground bg-card border border-border rounded-lg px-4 py-3">
                No authorised CBT centres registered in {state} yet.
              </p>
            )}

            {error && (
              <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedCentreId}
              className="w-full h-11 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm centre
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
