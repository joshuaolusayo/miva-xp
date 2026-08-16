import { create } from 'zustand';
import { api } from '@/lib/api-client';

/**
 * The student's own session state (spec section 29, Phase 5) — who is
 * writing, distinct from the centre session proving where they are. Same
 * pattern as centre-session-store: the access token lives only in the
 * ApiClient instance's memory, localStorage holds just the non-sensitive
 * display info so the UI can paint instantly on reload.
 */
export interface StudentSession {
  id: string;
  studentIdentifier: string;
  name: string;
  email: string | null;
  status: string;
  mustChangePassword: boolean;
}

const STORAGE_KEY = 'miva-cbt-student-session';

interface StudentSessionState {
  student: StudentSession | null;
  isAuthenticated: boolean;
  hydrated: boolean;
  setSession: (data: { student: StudentSession; accessToken: string }) => void;
  clearSession: () => void;
  /** Marks hydration complete — set by SessionHydrator after the single /auth/refresh call. */
  setHydrated: () => void;
}

export const useStudentSessionStore = create<StudentSessionState>((set) => ({
  student: null,
  isAuthenticated: false,
  hydrated: false,

  setSession: ({ student, accessToken }) => {
    api.setStudentToken(accessToken);
    api.setActiveScope('student');
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(student));
    }
    set({ student, isAuthenticated: true });
  },

  clearSession: () => {
    api.setStudentToken(null);
    api.setActiveScope('centre');
    if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY);
    set({ student: null, isAuthenticated: false });
  },

  setHydrated: () => set({ hydrated: true }),
}));
