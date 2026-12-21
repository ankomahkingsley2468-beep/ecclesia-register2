import { nativeApiFetch } from './nativeBridge';

const TOKEN_STORAGE_KEY = 'ecclesia_auth_token';

function readStoredToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();

export class ApiHttpError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export function setAuthToken(token: string | null): void {
  authToken = token;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (token) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage quota / privacy mode restrictions
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

const configuredApiBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL || '';
let apiBaseUrl = configuredApiBaseUrl.replace(/\/+$/, '');

export function setApiBaseUrl(url: string): void {
  apiBaseUrl = url ? url.replace(/\/+$/, '') : '';
}

export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (apiBaseUrl && path.startsWith('/')) {
    return `${apiBaseUrl}${path}`;
  }
  return path;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const requestPath = path.startsWith('/') ? path : `/${path}`;
  const nativeResponse = nativeApiFetch(requestPath, { ...options, headers });
  const res = nativeResponse
    ? await nativeResponse
    : await fetch(resolveApiUrl(path), {
        ...options,
        headers,
      });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiHttpError(
      (data as { error?: string }).error || `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}
