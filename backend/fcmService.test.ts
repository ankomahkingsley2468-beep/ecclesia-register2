import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFcmMulticastPayload,
  dispatchFcmMessages,
  EXPECTED_FIREBASE_PROJECT_ID,
  getFcmConfigStatus,
  parseServiceAccountFromEnv,
  readAndroidFirebaseProjectId,
} from './fcmService';

test('readAndroidFirebaseProjectId parses google-services.json cleanly and returns undefined when absent', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-gs-'));
  try {
    const missingPath = path.join(tmpDir, 'missing.json');
    assert.equal(readAndroidFirebaseProjectId(missingPath), undefined);

    const validPath = path.join(tmpDir, 'google-services.json');
    fs.writeFileSync(
      validPath,
      JSON.stringify({ project_info: { project_id: EXPECTED_FIREBASE_PROJECT_ID } }),
      'utf8'
    );
    assert.equal(readAndroidFirebaseProjectId(validPath), EXPECTED_FIREBASE_PROJECT_ID);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseServiceAccountFromEnv supports raw JSON, Base64, and FCM_SERVICE_ACCOUNT_JSON alias without exposing keys', () => {
  const sampleSa = {
    project_id: 'ecclesia-1e478',
    client_email: 'firebase-adminsdk@ecclesia-1e478.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\\nTESTKEYMATERIAL\\n-----END PRIVATE KEY-----\\n',
  };

  const rawParsed = parseServiceAccountFromEnv({
    FCM_SERVICE_ACCOUNT: JSON.stringify(sampleSa),
  });
  assert.equal(rawParsed.error, undefined);
  assert.equal(rawParsed.account?.projectId, 'ecclesia-1e478');
  assert.ok(rawParsed.account?.privateKey.includes('\nTESTKEYMATERIAL\n'));

  const base64Parsed = parseServiceAccountFromEnv({
    FCM_SERVICE_ACCOUNT: Buffer.from(JSON.stringify(sampleSa), 'utf8').toString('base64'),
  });
  assert.equal(base64Parsed.error, undefined);
  assert.equal(base64Parsed.account?.projectId, 'ecclesia-1e478');

  const aliasParsed = parseServiceAccountFromEnv({
    FCM_SERVICE_ACCOUNT_JSON: JSON.stringify(sampleSa),
  });
  assert.equal(aliasParsed.error, undefined);
  assert.equal(aliasParsed.account?.projectId, 'ecclesia-1e478');

  const badPem = parseServiceAccountFromEnv({
    FCM_SERVICE_ACCOUNT: JSON.stringify({ ...sampleSa, private_key: 'not-a-pem-key' }),
  });
  assert.equal(badPem.account, null);
  assert.ok(badPem.error?.includes('PEM'));

  const status = getFcmConfigStatus({
    FCM_SERVICE_ACCOUNT: JSON.stringify(sampleSa),
    VITE_FIREBASE_API_KEY: 'test-web-key',
    VITE_FIREBASE_APP_ID: '1:29719770360:web:test',
    VITE_FIREBASE_VAPID_KEY: 'test-vapid',
  });
  assert.equal(status.configured, true);
  assert.equal(status.mode, 'fcm_admin_v1');
  assert.equal(status.projectId, 'ecclesia-1e478');
  assert.equal(status.webConfigured, true);
  assert.equal(status.configError, undefined);
  assert.equal(JSON.stringify(status).includes('PRIVATE KEY'), false);
  assert.equal(JSON.stringify(status).includes('gserviceaccount.com'), false);
});

test('getFcmConfigStatus reports project mismatch and malformed JSON safely while remaining non-blocking', () => {
  const bad = getFcmConfigStatus({ FCM_SERVICE_ACCOUNT: '{invalid-json' });
  assert.equal(bad.configured, false);
  assert.equal(bad.mode, 'sync_fallback');
  assert.ok(bad.configError);

  const mismatchedSa = {
    project_id: 'other-project',
    client_email: 'sa@other.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n',
  };
  const mismatch = getFcmConfigStatus({ FCM_SERVICE_ACCOUNT: JSON.stringify(mismatchedSa) });
  assert.equal(mismatch.configured, true);
  assert.ok(mismatch.configError?.includes('does not match'));
});

test('dispatchFcmMessages falls back cleanly to sync_fallback when FCM_SERVICE_ACCOUNT is unavailable', async () => {
  const prev = process.env.FCM_SERVICE_ACCOUNT;
  const prevAlt = process.env.FCM_SERVICE_ACCOUNT_JSON;
  delete process.env.FCM_SERVICE_ACCOUNT;
  delete process.env.FCM_SERVICE_ACCOUNT_JSON;
  try {
    const res = await dispatchFcmMessages(
      [{ token: 'device_tok_123456', platform: 'android', userId: 'u1', memberId: 'm1' }],
      {
        churchId: 'ch_1',
        churchName: 'Grace Chapel',
        announcementId: 'ann_1',
        title: 'Prayer Night',
        body: 'Friday 6 PM',
        priority: 'normal',
      }
    );
    assert.equal(res.mode, 'sync_fallback');
    assert.equal(res.dispatched, 0);
    assert.deepEqual(res.failedTokens, []);
    assert.ok(res.reason?.includes('in-app sync'));
  } finally {
    if (prev !== undefined) process.env.FCM_SERVICE_ACCOUNT = prev;
    if (prevAlt !== undefined) process.env.FCM_SERVICE_ACCOUNT_JSON = prevAlt;
  }
});

test('buildFcmMulticastPayload enforces churchId, emergency urgency, Android clickAction, and web deep link', () => {
  const msg = buildFcmMulticastPayload(['tok_a', 'tok_b'], {
    churchId: 'church_grace',
    churchName: 'Grace Chapel International',
    announcementId: 'ann_99',
    title: 'Emergency Weather Update',
    body: 'Morning service moved to Main Sanctuary.',
    priority: 'emergency',
    authorName: 'Rev. Boateng',
    targetType: 'department',
    publishedAt: '2026-12-08T09:00:00.000Z',
  });

  assert.deepEqual(msg.tokens, ['tok_a', 'tok_b']);
  assert.ok(msg.notification.title.startsWith('[URGENT] Grace Chapel International:'));
  assert.equal(msg.data.churchId, 'church_grace');
  assert.equal(msg.data.announcementId, 'ann_99');
  assert.equal(msg.data.priority, 'emergency');
  assert.equal(msg.android.priority, 'high');
  assert.equal(msg.android.notification.channelId, 'ecclesia_announcements');
  assert.equal(msg.android.notification.clickAction, 'org.ecclesiaregister.app.OPEN_ANNOUNCEMENT');
  assert.equal(msg.webpush.headers.Urgency, 'high');
  assert.equal(msg.webpush.fcmOptions.link, '/?section=announcements&announcementId=ann_99');
});


