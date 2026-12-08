import crypto from 'node:crypto';

export interface FcmConfigStatus {
  configured: boolean;
  mode: 'fcm_v1' | 'fcm_legacy' | 'sync_fallback';
  projectId?: string;
}

export interface FcmDispatchTarget {
  token: string;
  platform: string;
  userId: string;
  memberId: string;
}

export interface FcmDispatchResult {
  mode: 'fcm_v1' | 'fcm_legacy' | 'sync_fallback';
  dispatched: number;
  failedTokens: string[];
  messageIdsByToken: Record<string, string>;
  reason?: string;
}

interface ServiceAccountJson {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedAccessToken: { token: string; expiresAtMs: number; clientEmail: string } | null = null;

const EXPECTED_FIREBASE_PROJECT_ID = 'ecclesia-1e478';

function parseServiceAccount(): ServiceAccountJson | null {
  const raw = (
    process.env.FCM_SERVICE_ACCOUNT?.trim() ||
    process.env.FCM_SERVICE_ACCOUNT_JSON?.trim() ||
    ''
  );
  if (!raw) return null;

  try {
    // Accept either the raw service-account JSON or its Base64-encoded text.
    const jsonText = raw.startsWith('{')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8').trim();
    if (!jsonText.startsWith('{')) return null;

    const parsed = JSON.parse(jsonText) as Partial<ServiceAccountJson>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      return null;
    }

    // Prevent a credential for a different Firebase project being used by this app.
    if (parsed.project_id !== EXPECTED_FIREBASE_PROJECT_ID) {
      return null;
    }

    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
    };
  } catch {
    return null;
  }
}

export function getFcmConfigStatus(): FcmConfigStatus {
  const sa = parseServiceAccount();
  if (sa) {
    return { configured: true, mode: 'fcm_v1', projectId: sa.project_id };
  }
  if (process.env.FCM_SERVER_KEY?.trim()) {
    return { configured: true, mode: 'fcm_legacy' };
  }
  return { configured: false, mode: 'sync_fallback' };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getGoogleOAuthAccessToken(sa: ServiceAccountJson): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedAccessToken &&
    cachedAccessToken.clientEmail === sa.client_email &&
    cachedAccessToken.expiresAtMs > Date.now() + 60_000
  ) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!tokenRes.ok) {
    throw new Error(`FCM OAuth token exchange failed (${tokenRes.status})`);
  }
  const json = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) {
    throw new Error('FCM OAuth response missing access_token');
  }
  cachedAccessToken = {
    token: json.access_token,
    expiresAtMs: Date.now() + Number(json.expires_in || 3600) * 1000,
    clientEmail: sa.client_email,
  };
  return json.access_token;
}

export async function dispatchFcmMessages(
  targets: FcmDispatchTarget[],
  payload: {
    churchId: string;
    churchName: string;
    announcementId: string;
    title: string;
    body: string;
    priority: 'normal' | 'emergency';
  }
): Promise<FcmDispatchResult> {
  if (targets.length === 0) {
    const status = getFcmConfigStatus();
    return {
      mode: status.mode,
      dispatched: 0,
      failedTokens: [],
      messageIdsByToken: {},
      reason: status.configured ? 'No registered device push tokens yet; delivered via app sync.' : 'FCM credentials not configured; automatic in-app sync active.',
    };
  }

  const sa = parseServiceAccount();
  if (sa) {
    try {
      const accessToken = await getGoogleOAuthAccessToken(sa);
      const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;
      let dispatched = 0;
      const failedTokens: string[] = [];
      const messageIdsByToken: Record<string, string> = {};

      for (const target of targets) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: target.token,
                notification: {
                  title: `${payload.churchName}: ${payload.title}`,
                  body: payload.body.slice(0, 220),
                },
                data: {
                  churchId: payload.churchId,
                  announcementId: payload.announcementId,
                  priority: payload.priority,
                },
                android: {
                  priority: payload.priority === 'emergency' ? 'HIGH' : 'NORMAL',
                  notification: {
                    click_action: 'org.ecclesiaregister.app.OPEN_ANNOUNCEMENT',
                  },
                },
              },
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { name?: string };
            dispatched += 1;
            messageIdsByToken[target.token] = data.name || `fcm_${Date.now()}`;
          } else {
            failedTokens.push(target.token);
          }
        } catch {
          failedTokens.push(target.token);
        }
      }

      return {
        mode: 'fcm_v1',
        dispatched,
        failedTokens,
        messageIdsByToken,
      };
    } catch (err: any) {
      return {
        mode: 'sync_fallback',
        dispatched: 0,
        failedTokens: targets.map((t) => t.token),
        messageIdsByToken: {},
        reason: err?.message || 'FCM HTTP v1 unavailable; fell back to automatic in-app sync.',
      };
    }
  }

  const legacyKey = process.env.FCM_SERVER_KEY?.trim();
  if (legacyKey) {
    let dispatched = 0;
    const failedTokens: string[] = [];
    const messageIdsByToken: Record<string, string> = {};
    for (const target of targets) {
      try {
        const res = await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            Authorization: `key=${legacyKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            to: target.token,
            notification: {
              title: `${payload.churchName}: ${payload.title}`,
              body: payload.body.slice(0, 220),
            },
            data: {
              churchId: payload.churchId,
              announcementId: payload.announcementId,
              priority: payload.priority,
            },
          }),
        });
        if (res.ok) {
          dispatched += 1;
          messageIdsByToken[target.token] = `fcm_legacy_${Date.now()}`;
        } else {
          failedTokens.push(target.token);
        }
      } catch {
        failedTokens.push(target.token);
      }
    }
    return {
      mode: 'fcm_legacy',
      dispatched,
      failedTokens,
      messageIdsByToken,
    };
  }

  return {
    mode: 'sync_fallback',
    dispatched: 0,
    failedTokens: [],
    messageIdsByToken: {},
    reason: 'FCM credentials not configured; using automatic in-app sync on open and reconnect.',
  };
}
