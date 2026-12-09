import type { UserAccount } from '../types/church';

interface NativeSession {
  token: string;
  user: UserAccount;
}

declare global {
  interface Window {
    EcclesiaNative?: {
      getSession: () => string;
      saveSession: (token: string, userJson: string, churchName: string) => void;
      clearSession: () => void;
      request: (requestId: string, path: string, method: string, headersJson: string, body: string) => void;
    };
    __ecclesiaNativeResolve?: (requestId: number, status: number, body: string) => void;
  }
}

/** Read the Android-owned session so React can restore login after an app restart. */
export function getNativeSession(): NativeSession | null {
  try {
    const raw = window.EcclesiaNative?.getSession();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeSession>;
    if (typeof parsed.token !== 'string' || !parsed.token || !parsed.user || typeof parsed.user !== 'object') {
      return null;
    }
    return { token: parsed.token, user: parsed.user as UserAccount };
  } catch {
    return null;
  }
}

/** Keep the native sync worker and the shared React interface on the same session. */
export function saveNativeSession(token: string, user: UserAccount, churchName: string): void {
  try {
    window.EcclesiaNative?.saveSession(token, JSON.stringify(user), churchName);
  } catch {
    // The shared web app must remain usable in browsers without the Android bridge.
  }
}

export function clearNativeSession(): void {
  try {
    window.EcclesiaNative?.clearSession();
  } catch {
    // Browser builds do not expose the Android bridge.
  }
}

let nextNativeRequestId = 0;
const pendingNativeRequests = new Map<number, (response: Response) => void>();

if (typeof window !== 'undefined') {
  window.__ecclesiaNativeResolve = (requestId, status, body) => {
    const resolve = pendingNativeRequests.get(requestId);
    if (!resolve) return;
    pendingNativeRequests.delete(requestId);
    const responseBody = [204, 205, 304].includes(status) ? null : body;
    resolve(new Response(responseBody, {
      status,
      headers: { 'Content-Type': 'application/json' },
    }));
  };
}

/** Use Android's OkHttp bridge to avoid WebView CORS restrictions while keeping browser fetch unchanged. */
export function nativeApiFetch(path: string, options: RequestInit = {}): Promise<Response> | null {
  const bridge = typeof window !== 'undefined' ? window.EcclesiaNative : undefined;
  if (!bridge?.request) return null;
  if (options.body != null && typeof options.body !== 'string') return null;

  const requestId = ++nextNativeRequestId;
  const headers = Object.fromEntries(new Headers(options.headers).entries());
  return new Promise<Response>((resolve, reject) => {
    pendingNativeRequests.set(requestId, resolve);
    try {
      bridge.request(
        String(requestId),
        path,
        (options.method || 'GET').toUpperCase(),
        JSON.stringify(headers),
        typeof options.body === 'string' ? options.body : ''
      );
    } catch (error) {
      pendingNativeRequests.delete(requestId);
      reject(error);
    }
  });
}
