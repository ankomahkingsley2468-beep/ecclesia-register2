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
    };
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
