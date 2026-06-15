export const TOKEN_KEY = 'mw_token';
const BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

export async function apiRequest<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers = new Headers();
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const init: RequestInit = { method: opts.method ?? 'GET', headers };
  if (opts.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    init.body = JSON.stringify(opts.body);
  }

  const res = await fetch(`${BASE}${path}`, init);

  if (res.status === 204 || res.headers.get('Content-Length') === '0') {
    if (!res.ok) throw new ApiError(res.status, res.statusText || 'request failed');
    // Defensive path — no app endpoint returns 204/empty; keeps T clean (no T|undefined widening).
    return undefined as T;
  }

  const isJson = res.headers.get('Content-Type')?.includes('application/json');
  let payload: unknown;
  try {
    payload = isJson ? await res.json() : await res.text();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const message =
      isJson && payload && typeof payload === 'object' && 'error' in payload
        ? typeof payload.error === 'string'
          ? payload.error
          : JSON.stringify(payload.error)
        : res.statusText || 'request failed';
    throw new ApiError(res.status, message);
  }
  return payload as T;
}
