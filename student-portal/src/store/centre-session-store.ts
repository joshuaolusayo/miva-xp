import { create } from 'zustand';
import { api } from '@/lib/api-client';

/**
 * The centre's session state — proof this browser authenticated against a
 * real CBT centre (spec sections 9/19/21), not the student's own identity
 * (Student auth lands with Phase 5). Mirrors management-portal's
 * auth-store.ts pattern: the access token lives only in the ApiClient
 * instance's memory, never persisted; localStorage holds just enough
 * non-sensitive centre info to paint the UI instantly on reload.
 */
export interface CentreSession {
  id: string;
  centreId: string;
  name: string;
  state: string;
  city: string;
  status: string;
  mustChangePassword: boolean;
}

const STORAGE_KEY = 'miva-cbt-student-centre-session';

interface CentreSessionState {
  centre: CentreSession | null;
  isAuthenticated: boolean;
  hydrated: boolean;
  setSession: (data: { centre: CentreSession; accessToken: string }) => void;
  clearSession: () => void;
  /** Marks hydration complete — set by SessionHydrator after the single /auth/refresh call. */
  setHydrated: () => void;
}

export const useCentreSessionStore = create<CentreSessionState>((set) => ({
  centre: null,
  isAuthenticated: false,
  hydrated: false,

  setSession: ({ centre, accessToken }) => {
    api.setToken(accessToken);
    api.setActiveScope('centre');
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(centre));
    }
    set({ centre, isAuthenticated: true });
  },

  clearSession: () => {
    api.setToken(null);
    if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY);
    set({ centre: null, isAuthenticated: false });
  },

  setHydrated: () => set({ hydrated: true }),
}));
