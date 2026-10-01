'use client';

import { useEffect } from 'react';
import { useCentreSessionStore } from '@/store/centre-session-store';
import { useStudentSessionStore } from '@/store/student-session-store';

/** Shape of the combined POST /auth/refresh response (see AuthController.refresh). */
interface RefreshResponse {
  accessToken?: string;
  user?: unknown;
  centre?: {
    id: string;
    centreId: string;
    name: string;
    state: string;
    city: string;
    status: string;
    mustChangePassword: boolean;
  };
  studentAccessToken?: string;
  student?: {
    id: string;
    studentIdentifier: string;
    name: string;
    email: string | null;
    status: string;
    mustChangePassword: boolean;
  };
}

/** `null` = no live session anywhere (or the call failed) — both local slots get cleared. */
let hydrationPromise: Promise<RefreshResponse | null> | null = null;

/**
 * ONE /auth/refresh call per full page load, shared by every caller. Refresh
 * tokens are single-use (the backend revokes the one it is given), so two
 * concurrent calls with the same cookie make the second one fail with 401 —
 * and a failed call used to wipe the session the first one had just restored.
 * React Strict Mode (dev) runs effects twice, which triggered exactly that, so
 * the in-flight promise lives at module level instead of inside the effect.
 */
function fetchSession(): Promise<RefreshResponse | null> {
  if (!hydrationPromise) {
    hydrationPromise = fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<RefreshResponse>) : null))
      .catch(() => null);
  }
  return hydrationPromise;
}

/**
 * Hydrates both principals' sessions on page load with ONE /auth/refresh call
 * (server-confirmed via the httpOnly cookie, not localStorage). A single call
 * is deliberate: the backend rotates whatever refresh cookie it reads, so two
 * parallel calls (one per store) would race and revoke the other's token,
 * logging the centre out on every reload. Each store is then restored from its
 * slot in the combined response.
 */
export function SessionHydrator() {
  const centreSetHydrated = useCentreSessionStore((s) => s.setHydrated);
  const studentSetHydrated = useStudentSessionStore((s) => s.setHydrated);

  useEffect(() => {
    let cancelled = false;
    fetchSession().then((body) => {
      if (cancelled) return;
      const centreStore = useCentreSessionStore.getState();
      const studentStore = useStudentSessionStore.getState();
      if (body?.centre && body.accessToken) {
        centreStore.setSession({ centre: body.centre, accessToken: body.accessToken });
      } else {
        centreStore.clearSession();
      }
      if (body?.student && body.studentAccessToken) {
        studentStore.setSession({ student: body.student, accessToken: body.studentAccessToken });
      } else {
        studentStore.clearSession();
      }
      centreSetHydrated();
      studentSetHydrated();
    });
    return () => {
      cancelled = true;
    };
  }, [centreSetHydrated, studentSetHydrated]);

  return null;
}
