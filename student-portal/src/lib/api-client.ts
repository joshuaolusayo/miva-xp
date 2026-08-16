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
