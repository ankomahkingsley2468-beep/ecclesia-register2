import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert, getApps, deleteApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

export interface FcmConfigStatus {
  configured: boolean;
  mode: 'fcm_admin_v1' | 'sync_fallback';
  projectId?: string;
  androidLinked?: boolean;
  webConfigured?: boolean;
  configError?: string;
}

export interface FcmDispatchTarget {
  token: string;
  platform: string;
  userId: string;
  memberId: string;
}

export interface FcmDispatchResult {
  mode: 'fcm_admin_v1' | 'sync_fallback';
  dispatched: number;
  failedTokens: string[];
  unregisteredTokens: string[];
  errorByToken: Record<string, string>;
  messageIdsByToken: Record<string, string>;
  reason?: string;
}

interface ParsedServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const UNREGISTERED_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

let cachedApp: { fingerprint: string; app: App } | null = null;

export const EXPECTED_FIREBASE_PROJECT_ID = 'ecclesia-1e478';

export function readAndroidFirebaseProjectId(customPath?: string): string | undefined {
  try {
    const gsPath = customPath || path.resolve(process.cwd(), 'android', 'app', 'google-services.json');
    if (!fs.existsSync(gsPath)) return undefined;
    const raw = fs.readFileSync(gsPath, 'utf8');
    const parsed = JSON.parse(raw) as { project_info?: { project_id?: string } };
    return parsed.project_info?.project_id?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export function isWebFirebaseEnvConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(
    env.VITE_FIREBASE_API_KEY?.trim() &&
      env.VITE_FIREBASE_APP_ID?.trim() &&
      env.VITE_FIREBASE_VAPID_KEY?.trim()
  );
}

export function parseServiceAccountFromEnv(
  env: Record<string, string | undefined> = process.env
): { account: ParsedServiceAccount | null; error?: string } {
  const raw = env.FCM_SERVICE_ACCOUNT?.trim() || env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    return { account: null };
  }

  let jsonText = raw;
  if (!raw.startsWith('{')) {
    try {
      const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      return { account: null, error: 'FCM_SERVICE_ACCOUNT is not valid JSON or base64 JSON.' };
    }
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<ServiceAccount> & {
      project_id?: string;
      client_email?: string;
      private_key?: string;
    };
    const projectId = (parsed.projectId || parsed.project_id || '').trim();
    const clientEmail = (parsed.clientEmail || parsed.client_email || '').trim();
    const privateKeyRaw = parsed.privateKey || parsed.private_key || '';
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n').trim();

    if (!projectId || !clientEmail || !privateKey) {
      return {
        account: null,
        error: 'FCM_SERVICE_ACCOUNT is missing required fields (project_id, client_email, private_key).',
      };
    }

    if (!privateKey.includes('BEGIN') || !privateKey.includes('PRIVATE KEY')) {
      return {
        account: null,
        error: 'FCM_SERVICE_ACCOUNT private_key is not a valid PEM private key.',
      };
    }

    return {
      account: { projectId, clientEmail, privateKey },
    };
  } catch {
    return {
      account: null,
      error: 'FCM_SERVICE_ACCOUNT could not be parsed as JSON.',
    };
  }
}

async function getFirebaseAdminApp(sa: ParsedServiceAccount): Promise<App> {
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${sa.projectId}:${sa.clientEmail}:${sa.privateKey}`)
    .digest('hex')
    .slice(0, 16);

  if (cachedApp && cachedApp.fingerprint === fingerprint) {
    return cachedApp.app;
  }

  const appName = `ecclesia_fcm_${fingerprint}`;
  const existing = getApps().find((a) => a.name === appName);
  if (existing) {
    cachedApp = { fingerprint, app: existing };
    return existing;
  }

  // Clean up prior rotated Admin app instances cleanly
  for (const old of getApps()) {
    if (old.name.startsWith('ecclesia_fcm_') && old.name !== appName) {
      await deleteApp(old).catch(() => {});
    }
  }

  const app = initializeApp(
    {
      credential: cert({
        projectId: sa.projectId,
        clientEmail: sa.clientEmail,
        privateKey: sa.privateKey,
      }),
      projectId: sa.projectId,
    },
    appName
  );
  cachedApp = { fingerprint, app };
  return app;
}

export function getFcmConfigStatus(
  env: Record<string, string | undefined> = process.env
): FcmConfigStatus {
  const androidProjectId = readAndroidFirebaseProjectId();
  const expectedProjectId =
    androidProjectId ||
    env.FIREBASE_PROJECT_ID?.trim() ||
    env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    EXPECTED_FIREBASE_PROJECT_ID;
  const webConfigured = isWebFirebaseEnvConfigured(env);
  const { account, error } = parseServiceAccountFromEnv(env);

  if (account) {
    const projectMismatch =
      expectedProjectId && account.projectId !== expectedProjectId
        ? `Service account project "${account.projectId}" does not match expected Firebase project "${expectedProjectId}".`
        : undefined;
    return {
      configured: true,
      mode: 'fcm_admin_v1',
      projectId: account.projectId,
      androidLinked: Boolean(androidProjectId),
      webConfigured,
      ...(projectMismatch ? { configError: projectMismatch } : {}),
    };
  }

  return {
    configured: false,
    mode: 'sync_fallback',
    projectId: androidProjectId || expectedProjectId,
    androidLinked: Boolean(androidProjectId),
    webConfigured,
    ...(error ? { configError: error } : {}),
  };
}

function sanitizeFcmError(err: { code?: string; message?: string } | undefined): string {
  if (!err) return 'Push delivery failed';
  const code = err.code ? `${err.code}: ` : '';
  const msg = (err.message || 'Unknown FCM error').slice(0, 140);
  return `${code}${msg}`;
}

export interface FcmNotificationPayloadInput {
  churchId: string;
  churchName: string;
  announcementId: string;
  title: string;
  body: string;
  priority: 'normal' | 'emergency';
  authorName?: string;
  targetType?: string;
  publishedAt?: string;
}

export function buildFcmMulticastPayload(
  tokens: string[],
  payload: FcmNotificationPayloadInput
) {
  const titlePrefix = payload.priority === 'emergency' ? '[URGENT] ' : '';
  const fullTitle = `${titlePrefix}${payload.churchName}: ${payload.title}`.slice(0, 120);
  const fullBody = payload.body.slice(0, 220);

  return {
    tokens,
    notification: {
      title: fullTitle,
      body: fullBody,
    },
    data: {
      churchId: payload.churchId,
      churchName: payload.churchName,
      announcementId: payload.announcementId,
      priority: payload.priority,
      title: payload.title.slice(0, 120),
      body: payload.body.slice(0, 500),
      authorName: (payload.authorName || 'Church Leadership').slice(0, 80),
      targetType: payload.targetType || 'all',
      publishedAt: payload.publishedAt || new Date().toISOString(),
    },
    android: {
      priority: (payload.priority === 'emergency' ? 'high' : 'normal') as 'high' | 'normal',
      notification: {
        channelId: 'ecclesia_announcements',
        tag: payload.announcementId,
        clickAction: 'org.ecclesiaregister.app.OPEN_ANNOUNCEMENT',
      },
    },
    webpush: {
      headers: {
        Urgency: payload.priority === 'emergency' ? 'high' : 'normal',
      },
      notification: {
        title: fullTitle,
        body: fullBody,
        tag: `${payload.churchId}_${payload.announcementId}`,
      },
      fcmOptions: {
        link: `/?section=announcements&announcementId=${encodeURIComponent(payload.announcementId)}`,
      },
    },
  };
}

export async function dispatchFcmMessages(
  targets: FcmDispatchTarget[],
  payload: FcmNotificationPayloadInput
): Promise<FcmDispatchResult> {
  const status = getFcmConfigStatus();
  if (targets.length === 0) {
    return {
      mode: status.mode,
      dispatched: 0,
      failedTokens: [],
      unregisteredTokens: [],
      errorByToken: {},
      messageIdsByToken: {},
      reason: status.configured
        ? 'No registered device push tokens yet; delivered via automatic in-app sync.'
        : 'FCM_SERVICE_ACCOUNT not configured; automatic in-app sync active.',
    };
  }

  const { account, error } = parseServiceAccountFromEnv();
  if (!account) {
    return {
      mode: 'sync_fallback',
      dispatched: 0,
      failedTokens: [],
      unregisteredTokens: [],
      errorByToken: {},
      messageIdsByToken: {},
      reason: error || 'FCM_SERVICE_ACCOUNT not configured; using automatic in-app sync.',
    };
  }

  try {
    const app = await getFirebaseAdminApp(account);
    const messaging = getMessaging(app);

    let dispatched = 0;
    const failedTokens: string[] = [];
    const unregisteredTokens: string[] = [];
    const errorByToken: Record<string, string> = {};
    const messageIdsByToken: Record<string, string> = {};

    // Firebase Admin SDK sendEachForMulticast accepts up to 500 tokens per batch
    for (let i = 0; i < targets.length; i += 500) {
      const batchTargets = targets.slice(i, i + 500);
      const batchTokens = batchTargets.map((t) => t.token);

      const response = await messaging.sendEachForMulticast(
        buildFcmMulticastPayload(batchTokens, payload)
      );

      response.responses.forEach((resp, idx) => {
        const token = batchTokens[idx];
        if (resp.success) {
          dispatched += 1;
          messageIdsByToken[token] = resp.messageId || `fcm_${Date.now()}`;
        } else {
          failedTokens.push(token);
          errorByToken[token] = sanitizeFcmError(resp.error);
          if (resp.error?.code && UNREGISTERED_ERROR_CODES.has(resp.error.code)) {
            unregisteredTokens.push(token);
          }
        }
      });
    }

    return {
      mode: 'fcm_admin_v1',
      dispatched,
      failedTokens,
      unregisteredTokens,
      errorByToken,
      messageIdsByToken,
    };
  } catch (err: any) {
    const safeReason =
      typeof err?.message === 'string'
        ? err.message.slice(0, 160)
        : 'Firebase Admin SDK push failed; fell back to automatic in-app sync.';
    const errorByToken: Record<string, string> = {};
    for (const t of targets) {
      errorByToken[t.token] = safeReason;
    }
    return {
      mode: 'sync_fallback',
      dispatched: 0,
      failedTokens: targets.map((t) => t.token),
      unregisteredTokens: [],
      errorByToken,
      messageIdsByToken: {},
      reason: safeReason,
    };
  }
}
