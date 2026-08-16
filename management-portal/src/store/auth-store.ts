import { create } from 'zustand';
import { UserRole } from '@shared/enums';
import { api, setUnauthorizedHandler } from '@/lib/api-client';

export interface PortalUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  mustChangePassword: boolean;
}

const STORAGE_KEY = 'miva-cbt-portal-user';

interface AuthState {
  user: PortalUser | null;
  isAuthenticated: boolean;
  hydrated: boolean;
  setAuth: (data: { user: PortalUser; accessToken: string }) => void;
  clearAuth: () => void;
  hydrate: () => Promise<void>;
}

/**
 * The access token itself is kept ONLY in the ApiClient instance's memory —
 * never persisted. localStorage here holds just enough non-sensitive user
 * info to paint the UI instantly on reload, before hydrate() confirms the
 * session against the httpOnly refresh cookie.
 */
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  hydrated: false,

  setAuth: ({ user, accessToken }) => {
    api.setToken(accessToken);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    }
    set({ user, isAuthenticated: true });
  },

  clearAuth: () => {
    api.setToken(null);
    if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY);
    set({ user: null, isAuthenticated: false });
  },

  hydrate: async () => {
    if (typeof window === 'undefined') {
      set({ hydrated: true });
      return;
    }
    try {
      const res = await fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' });
      if (res.ok) {
        const body = await res.json();
        if (body.accessToken && body.user) {
          api.setToken(body.accessToken);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(body.user));
          set({ user: body.user, isAuthenticated: true });
          return;
        }
      }
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Silent — user stays unauthenticated and is routed to /login.
    } finally {
      set({ hydrated: true });
    }
  },
}));

// A request that 401s AND fails its refresh-cookie retry means the session
// is genuinely over (not just a stale in-memory token) — flip auth state so
// PortalLayout's own effect picks it up and redirects to /login, instead of
// every subsequent query silently failing forever with a dead token.
setUnauthorizedHandler(() => useAuthStore.getState().clearAuth());
