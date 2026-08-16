// Management Portal API client. Every request is same-origin (proxied to the
// backend via next.config.ts rewrites()) so the httpOnly refresh cookie
// stays first-party. The access token itself lives only in memory (never
// localStorage) — see store/auth-store.ts for the persistence strategy.
const API_BASE = '/api/v1';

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

/**
 * Called when a request 401s and the refresh-cookie retry also fails —
 * i.e. the session is genuinely over, not just a momentarily-stale access
 * token. Registered by the auth store (see store/auth-store.ts) so this
 * module doesn't need to import it back (that store already imports `api`).
 * Without this, a session that truly expired mid-use left the app calling
 * every query/mutation with a dead token forever — no query anywhere reads
 * an `isError` state to notice, so the UI just quietly showed empty lists.
 */
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(handler: UnauthorizedHandler) {
  onUnauthorized = handler;
}

class ApiClient {
  private accessToken: string | null = null;
  private refreshPromise: Promise<boolean> | null = null;

  setToken(token: string | null) {
    this.accessToken = token;
  }

  getToken(): string | null {
    return this.accessToken;
  }

  /**
   * Returns a token that's valid right now (refreshing first if the
   * in-memory one is expired or about to be) — for callers that open a
   * long-lived WebSocket rather than a plain REST call, since a socket only
   * authenticates once per (re)connection attempt and can't rely on the
   * normal request()-level 401-retry. See use-realtime-devices.ts /
   * use-realtime-monitoring.ts.
   */
  async ensureFreshToken(): Promise<string | null> {
    const current = this.accessToken;
    const expiryMs = current ? getTokenExpiryMs(current) : null;
    if (current && expiryMs !== null && expiryMs - Date.now() > TOKEN_EXPIRY_SKEW_MS) {
      return current;
    }
    await this.tryRefresh();
    return this.accessToken;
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
        if (!body.accessToken) return false;
        this.accessToken = body.accessToken;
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

    // FormData bodies (CSV upload) must NOT get an explicit Content-Type —
    // the browser sets `multipart/form-data; boundary=...` itself.
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    const headers: Record<string, string> = {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(customHeaders as Record<string, string>),
    };
    if (this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;

    const response = await fetch(url, { headers, credentials: 'include', body, ...rest });

    if (response.status === 401 && !isRetry && path !== '/auth/refresh') {
      const refreshed = await this.tryRefresh();
      if (refreshed) return this.request<T>(path, options, true);
      onUnauthorized?.();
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
  /** Multipart upload (e.g. exam question CSV) — bypasses the default JSON Content-Type. */
  postForm<T>(path: string, formData: FormData) {
    return this.request<T>(path, { method: 'POST', body: formData });
  }
  /** For non-JSON GET responses (e.g. the CSV question-import template) — still goes through the same Bearer-token auth, including the 401-refresh-retry every other request path gets. */
  async getBlob(path: string, isRetry = false): Promise<Blob> {
    const url = this.buildUrl(path);
    const headers: Record<string, string> = {};
    if (this.accessToken) headers.Authorization = `Bearer ${this.accessToken}`;
    const response = await fetch(url, { headers, credentials: 'include' });

    if (response.status === 401 && !isRetry) {
      const refreshed = await this.tryRefresh();
      if (refreshed) return this.getBlob(path, true);
      onUnauthorized?.();
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({ error: { code: 'UNKNOWN_ERROR', message: response.statusText } }));
      throw new ApiError(response.status, errorBody);
    }
    return response.blob();
  }
}

export const api = new ApiClient();
