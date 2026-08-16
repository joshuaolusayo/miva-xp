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

/**
 * Hydrates both principals' sessions on page load with ONE /auth/refresh call
 * (server-confirmed via the httpOnly cookie, not localStorage). A single call
 * is deliberate: the backend rotates whatever refresh cookie it reads, so two
 * parallel calls (one per store) would race and revoke the other's token,
 * logging the centre out on every reload. Each store is then restored from its
 * slot in the combined response. Runs once per page mount in the layout.
 */
export function SessionHydrator() {
  const centreSetHydrated = useCentreSessionStore((s) => s.setHydrated);
  const studentSetHydrated = useStudentSessionStore((s) => s.setHydrated);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const centreStore = useCentreSessionStore.getState();
      const studentStore = useStudentSessionStore.getState();
      try {
        const res = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
        if (res.ok) {
          const body = (await res.json()) as RefreshResponse;
          if (body.centre && body.accessToken) {
            centreStore.setSession({ centre: body.centre, accessToken: body.accessToken });
          } else {
            centreStore.clearSession();
          }
          if (body.student && body.studentAccessToken) {
            studentStore.setSession({ student: body.student, accessToken: body.studentAccessToken });
          } else {
            studentStore.clearSession();
          }
        } else {
          // No live session anywhere — drop both local slots.
          centreStore.clearSession();
          studentStore.clearSession();
        }
      } catch {
        centreStore.clearSession();
        studentStore.clearSession();
      } finally {
        if (!cancelled) {
          centreStore.setHydrated();
          studentStore.setHydrated();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [centreSetHydrated, studentSetHydrated]);

  return null;
}
