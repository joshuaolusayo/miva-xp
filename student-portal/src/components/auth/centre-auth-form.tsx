'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/lib/api-client';
import { useCentreSessionStore, type CentreSession } from '@/store/centre-session-store';
import { PasswordInput } from '@/components/ui/password-input';
import { useEntryFlowStore } from '@/store/entry-flow-store';

/**
 * Wired against the real Centre login endpoint (spec section 21 / Phase 2 —
 * see docs/FEATURES.md). This authenticates the CENTRE, not the student —
 * it proves the browser is at an authorised CBT centre before the student
 * proceeds to exam selection (Phase 5).
 */
export function CentreAuthForm() {
  const router = useRouter();
  const setSession = useCentreSessionStore((s) => s.setSession);
  const setCentre = useEntryFlowStore((s) => s.setCentre);

  const [centreId, setCentreId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!centreId.trim() || !password) {
      setError('Enter both the Centre ID and password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.post<{ accessToken: string; centre: CentreSession }>('/auth/centre-login', {
        centreId: centreId.trim(),
        password,
      });
      setSession({ centre: result.centre, accessToken: result.accessToken });
      setCentre(result.centre.centreId);
      router.push('/exam-portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>

        <h1 className="text-lg font-bold text-foreground mb-1">Centre authentication</h1>
        <p className="text-sm text-muted-foreground mb-6">Enter the Centre ID and password provided by your CBT centre.</p>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="centreId" className="text-sm font-medium text-foreground">
              Centre ID
            </label>
            <input
              id="centreId"
              placeholder="CBT-LAG-00027"
              autoComplete="off"
              value={centreId}
              onChange={(e) => setCentreId(e.target.value)}
              className="flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              Centre password
            </label>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={cn(
              'w-full h-11 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors',
              'inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:pointer-events-none',
            )}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue
          </button>
        </form>
      </div>
    </div>
  );
}
