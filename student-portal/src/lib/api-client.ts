/**
 * Student Portal API client. Mirrors management-portal/src/lib/api-client.ts —
 * every request is same-origin (proxied to the backend via next.config.ts
 * rewrites()) so the httpOnly refresh cookie stays first-party. Each
 * frontend has its own cookie jar (separate origins), so a centre session
 * here never collides with an admin session in the Management Portal.
 *
 * Phase 5 (Student Exam Flow): the student portal legitimately holds TWO
 * principals at once — the CBT centre (proves the browser's physical
 * location, spec section 21) and the student (proves who is writing, spec
 * section 29). They are kept in separate slots with an explicit active
 * scope so a request never accidentally authenticates as the wrong
 * principal. The access tokens live only in memory, never localStorage.
 */
const API_BASE = '/api/v1';

type AuthScope = 'centre' | 'student';

/** Refresh proactively if the current token expires within this many ms — covers clock drift and however long the caller takes to actually use the token it gets back. */
const TOKEN_EXPIRY_SKEW_MS = 15_000;

/** Decodes a JWT's `exp` claim without verifying the signature — client-side, purely to decide whether it's worth refreshing before use. Never trust this for anything security-relevant; the server verifies for real. */
function getTokenExpiryMs(token: string): number | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const parsed = JSON.parse(json) as { exp?: number };
    return typeof parsed.exp === 'number' ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

interface StructuredErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

export class ApiError extends Error {
  code: string;
  details?: Record<string, unknown>;
  status: number;

  constructor(status: number, body: StructuredErrorBody) {
    super(body.error?.message ?? 'Request failed');
    this.status = status;
    this.code = body.error?.code ?? 'UNKNOWN_ERROR';
    this.details = body.error?.details;
  }
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>;
}

class ApiClient {
  private centreToken: string | null = null;
  private studentToken: string | null = null;
  private activeScope: AuthScope = 'centre';
  private refreshPromise: Promise<boolean> | null = null;
  private refreshCentrePromise: Promise<boolean> | null = null;

  /** Sets the CBT-centre principal's access token (legacy alias: was the only token). */
  setToken(token: string | null) {
    this.centreToken = token;
  }

  /** Sets the student principal's access token (Phase 5). */
  setStudentToken(token: string | null) {
    this.studentToken = token;
  }

  getToken(): string | null {
    if (this.activeScope === 'student' && this.studentToken) return this.studentToken;
    if (this.activeScope === 'centre' && this.centreToken) return this.centreToken;
    // The active principal's token may be missing (e.g. student just signed
    // out while the centre session lives on) — fall back to whichever slot
    // still holds a token rather than failing auth entirely.
    return this.studentToken ?? this.centreToken;
  }

  /** Switches which principal's access token the next requests use. */
  setActiveScope(scope: AuthScope) {
    this.activeScope = scope;
  }

  getActiveScope(): AuthScope {
    return this.activeScope;
  }

  /**
   * Returns a token that's valid right now (refreshing first if the
   * in-memory one is expired or about to be), for callers that can't rely
   * on the normal request()-level 401-retry — chiefly the device-presence
   * WebSocket (use-device-connection.ts). A plain REST call self-heals a
   * stale token via that retry, but a WebSocket authenticates once per
   * connection attempt with whatever token it's handed; if that token is
   * already expired, the server rejects the handshake outright and
   * Socket.IO's automatic reconnection loop keeps retrying with that exact
   * same stale token forever — every attempt fails identically, and the
   * device shows OFFLINE until something (a full page reload) hands it a
   * fresh one. Calling this right before every (re)connection attempt closes
   * that gap.
   */
  async ensureFreshToken(): Promise<string | null> {
    const current = this.getToken();
    const expiryMs = current ? getTokenExpiryMs(current) : null;
    // No token, or we couldn't read an expiry (be conservative and refresh),
    // or it's expired/expiring soon — try to get a better one. A decode
    // failure or expired-with-no-token case can still fail below; that's a
    // real "you're logged out" state, not something to paper over.
    if (current && expiryMs !== null && expiryMs - Date.now() > TOKEN_EXPIRY_SKEW_MS) {
      return current;
    }
    await this.tryRefresh();
    return this.getToken();
  }

  /**
   * ensureFreshToken(), but pinned to the CENTRE principal regardless of
   * which candidate is signed in. The device-presence WebSocket must always
   * authenticate as the centre (that's what creates/keeps its Device row),
   * but a kiosk browser mid-exam holds TWO sessions at once — centre plus
   * the current candidate — and the plain getToken()/ensureFreshToken()
   * path follows activeScope, which is 'student' for the entire exam. A
   * socket that refreshed through THAT path came back with a student JWT,
   * which the backend treats as an anonymous observer: no Device row, no
   * error — the laptop silently vanished from live monitoring (Online /
   * In Exam = 0) while its candidate kept writing.
   *
   * This hits /auth/refresh?scope=centre explicitly, which reads only the
   * centre refresh cookie even while the student cookie is present, and
   * only ever writes the centre slot here.
   */
  async ensureFreshCentreToken(): Promise<string | null> {
    const current = this.centreToken;
    const expiryMs = current ? getTokenExpiryMs(current) : null;
    if (current && expiryMs !== null && expiryMs - Date.now() > TOKEN_EXPIRY_SKEW_MS) {
      return current;
    }
    await this.tryRefreshCentre();
    return this.centreToken;
  }

  private async tryRefreshCentre(): Promise<boolean> {
    if (this.refreshCentrePromise) return this.refreshCentrePromise;
    this.refreshCentrePromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh?scope=centre`, { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const body = await res.json();
        if (!body.accessToken) return false;
        this.centreToken = body.accessToken as string;
        return true;
      } catch {
        return false;
      } finally {
        this.refreshCentrePromise = null;
      }
    })();
    return this.refreshCentrePromise;
  }

  private buildUrl(path: string, params?: RequestOptions['params']): string {
    const query = params
      ? Object.entries(params)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return `${API_BASE}${path}${query ? `?${query}` : ''}`;
  }

  private async tryRefresh(): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const body = await res.json();
        if (!body.accessToken && !body.studentAccessToken) return false;
        // Combined response — refresh whichever principal(s) the server restored.
        if (body.studentAccessToken) this.studentToken = body.studentAccessToken;
        if (body.accessToken) this.centreToken = body.accessToken;
        return true;
      } catch {
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }

  private async request<T>(path: string, options: RequestOptions = {}, isRetry = false): Promise<T> {
    const { params, headers: customHeaders, body, ...rest } = options;
    const url = this.buildUrl(path, params);

    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(customHeaders as Record<string, string>) };
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, { headers, credentials: 'include', body, ...rest });

    if (response.status === 401 && !isRetry && path !== '/auth/refresh') {
      const refreshed = await this.tryRefresh();
      if (refreshed) return this.request<T>(path, options, true);
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({ error: { code: 'UNKNOWN_ERROR', message: response.statusText } }));
      throw new ApiError(response.status, errorBody);
    }

    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  get<T>(path: string, params?: RequestOptions['params']) {
    return this.request<T>(path, { method: 'GET', params });
  }
  /**
   * Signs out ONLY the candidate: revokes the student's refresh token and
   * cookie, leaves the CBT centre's session untouched (the kiosk stays signed
   * in as the centre so the next candidate can start).
   */
  async signOutStudent(): Promise<void> {
    try {
      await fetch(`${API_BASE}/auth/student-logout`, { method: 'POST', credentials: 'include' });
    } catch {
      /* offline: local state is still cleared by the caller */
    }
    this.studentToken = null;
    this.activeScope = 'centre';
  }

  /**
   * Full sign-out (centre AND student): asks the backend to revoke the refresh tokens and clear the
   * httpOnly cookies. Clearing only client state is not enough — the cookie
   * would restore the session on the next page load. Never throws.
   */
  async signOutEverywhere(): Promise<void> {
    try {
      await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      /* offline: local state is still cleared by the caller */
    }
    this.centreToken = null;
    this.studentToken = null;
  }

  post<T>(path: string, data?: unknown) {
    return this.request<T>(path, { method: 'POST', body: data ? JSON.stringify(data) : undefined });
  }
  put<T>(path: string, data?: unknown) {
    return this.request<T>(path, { method: 'PUT', body: data ? JSON.stringify(data) : undefined });
  }
  patch<T>(path: string, data?: unknown) {
    return this.request<T>(path, { method: 'PATCH', body: data ? JSON.stringify(data) : undefined });
  }
  delete<T>(path: string) {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export const api = new ApiClient();
