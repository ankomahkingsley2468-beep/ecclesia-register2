import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage, type MessagePayload } from 'firebase/messaging';

export const ECCLESIA_FIREBASE_DEFAULTS = {
  projectId: 'ecclesia-1e478',
  authDomain: 'ecclesia-1e478.firebaseapp.com',
  storageBucket: 'ecclesia-1e478.firebasestorage.app',
  messagingSenderId: '29719770360',
} as const;

export interface WebFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

export interface WebFirebaseConfigStatus {
  projectId: string;
  messagingSenderId: string;
  storageBucket: string;
  authDomain: string;
  hasWebAppCredentials: boolean;
  missingKeys: string[];
}

export function getWebFirebaseConfig(): WebFirebaseConfig {
  const env = import.meta.env || ({} as Record<string, string | undefined>);
  return {
    apiKey: (env.VITE_FIREBASE_API_KEY || '').trim(),
    authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || ECCLESIA_FIREBASE_DEFAULTS.authDomain).trim(),
    projectId: (env.VITE_FIREBASE_PROJECT_ID || ECCLESIA_FIREBASE_DEFAULTS.projectId).trim(),
    storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET || ECCLESIA_FIREBASE_DEFAULTS.storageBucket).trim(),
    messagingSenderId: (env.VITE_FIREBASE_MESSAGING_SENDER_ID || ECCLESIA_FIREBASE_DEFAULTS.messagingSenderId).trim(),
    appId: (env.VITE_FIREBASE_APP_ID || '').trim(),
    vapidKey: (env.VITE_FIREBASE_VAPID_KEY || '').trim(),
  };
}

export function getWebFirebaseConfigStatus(): WebFirebaseConfigStatus {
  const cfg = getWebFirebaseConfig();
  const missingKeys: string[] = [];
  if (!cfg.apiKey) missingKeys.push('VITE_FIREBASE_API_KEY');
  if (!cfg.appId) missingKeys.push('VITE_FIREBASE_APP_ID');
  if (!cfg.vapidKey) missingKeys.push('VITE_FIREBASE_VAPID_KEY');
  return {
    projectId: cfg.projectId,
    messagingSenderId: cfg.messagingSenderId,
    storageBucket: cfg.storageBucket,
    authDomain: cfg.authDomain,
    hasWebAppCredentials: missingKeys.length === 0,
    missingKeys,
  };
}

function getOrInitWebFirebaseApp(cfg: WebFirebaseConfig): FirebaseApp {
  const existing = getApps().find((a) => a.name === 'ecclesia-web');
  if (existing) return existing;
  if (getApps().length > 0) return getApp();
  return initializeApp(
    {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain,
      projectId: cfg.projectId,
      storageBucket: cfg.storageBucket,
      messagingSenderId: cfg.messagingSenderId,
      appId: cfg.appId,
    },
    'ecclesia-web'
  );
}

export async function registerFcmServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('./firebase-messaging-sw.js', { scope: './' });
  } catch {
    return null;
  }
}

export async function syncServiceWorkerActiveChurch(churchId: string | null): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('./firebase-messaging-sw.js');
    const target = reg?.active || reg?.waiting || reg?.installing || navigator.serviceWorker.controller;
    target?.postMessage({
      type: 'SET_ACTIVE_CHURCH',
      churchId: churchId || '',
    });
  } catch {
    // Ignore service worker messaging errors in restricted contexts
  }
}

const SESSION_FCM_TOKEN_KEY = 'ecclesia_web_fcm_token';

export function getSavedWebFcmToken(): string | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_FCM_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

export function clearSavedWebFcmToken(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_FCM_TOKEN_KEY);
    }
  } catch {
    // Ignore
  }
}

export async function requestWebFcmToken(): Promise<{
  permissionGranted: boolean;
  token: string | null;
  isRealFcmToken: boolean;
  reason: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      permissionGranted: false,
      token: null,
      isRealFcmToken: false,
      reason: 'Browser notifications are unavailable here; automatic in-app announcement sync remains active.',
    };
  }

  const permission =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      permissionGranted: false,
      token: null,
      isRealFcmToken: false,
      reason: 'Notification permission was not granted; announcements still synchronize inside your church portal.',
    };
  }

  const swReg = await registerFcmServiceWorker();
  const status = getWebFirebaseConfigStatus();
  if (!status.hasWebAppCredentials) {
    return {
      permissionGranted: true,
      token: null,
      isRealFcmToken: false,
      reason: `Browser notifications & automatic church sync enabled. Add ${status.missingKeys.join(', ')} for background FCM Web Push.`,
    };
  }

  const supported = await isSupported().catch(() => false);
  if (!supported || !swReg) {
    return {
      permissionGranted: true,
      token: null,
      isRealFcmToken: false,
      reason: 'Browser alerts enabled; FCM Web Push is unsupported in this browser window so in-app sync is used.',
    };
  }

  try {
    const cfg = getWebFirebaseConfig();
    const app = getOrInitWebFirebaseApp(cfg);
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: cfg.vapidKey,
      serviceWorkerRegistration: swReg,
    });
    if (!token) {
      return {
        permissionGranted: true,
        token: null,
        isRealFcmToken: false,
        reason: 'Could not retrieve an FCM Web Push token; in-app notification sync remains active.',
      };
    }
    try {
      sessionStorage.setItem(SESSION_FCM_TOKEN_KEY, token);
    } catch {
      // Ignore storage errors
    }
    return {
      permissionGranted: true,
      token,
      isRealFcmToken: true,
      reason: `Firebase Cloud Messaging Web Push active (${cfg.projectId}).`,
    };
  } catch (err: any) {
    return {
      permissionGranted: true,
      token: null,
      isRealFcmToken: false,
      reason: `Browser alerts enabled; FCM push registration unavailable (${err?.message || 'check Web API key & VAPID key'}).`,
    };
  }
}

export async function subscribeForegroundFcmMessages(
  activeChurchId: string,
  onChurchMessage: (payload: MessagePayload) => void
): Promise<() => void> {
  if (!activeChurchId) return () => {};
  const status = getWebFirebaseConfigStatus();
  if (!status.hasWebAppCredentials) return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};

  try {
    const app = getOrInitWebFirebaseApp(getWebFirebaseConfig());
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      const payloadChurchId = payload.data?.churchId || '';
      if (!payloadChurchId || payloadChurchId !== activeChurchId) {
        return;
      }
      onChurchMessage(payload);
    });
  } catch {
    return () => {};
  }
}
