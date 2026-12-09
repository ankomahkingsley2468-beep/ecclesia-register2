import { nativeApiFetch } from './nativeBridge';

let authToken: string | null = null;

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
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
    headers['Authorization'] = 'Bearer ' + authToken;
  }

  const requestPath = path.startsWith('/') ? path : '/' + path;
  const requestUrl = API_BASE_URL ? API_BASE_URL + requestPath : requestPath;
  const nativeResponse = nativeApiFetch(requestPath, { ...options, headers });
  const res = nativeResponse
    ? await nativeResponse
    : await fetch(requestUrl, {
        ...options,
        headers,
      });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Request failed (' + res.status + ')');
  }
  return data as T;
}
