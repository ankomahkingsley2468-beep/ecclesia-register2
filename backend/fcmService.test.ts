import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { getFcmConfigStatus } from './fcmService';

const keys = ['FCM_SERVICE_ACCOUNT', 'FCM_SERVICE_ACCOUNT_JSON', 'FCM_SERVER_KEY'] as const;
const original = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of keys) {
    original.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of keys) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  original.clear();
});

const validAccount = {
  project_id: 'ecclesia-1e478',
  client_email: 'firebase-adminsdk@example.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\\nplaceholder-for-unit-test\\n-----END PRIVATE KEY-----\\n',
};

test('uses sync fallback when no FCM credential is configured', () => {
  assert.deepEqual(getFcmConfigStatus(), {
    configured: false,
    mode: 'sync_fallback',
  });
});

test('accepts a raw FCM_SERVICE_ACCOUNT JSON value for the expected project', () => {
  process.env.FCM_SERVICE_ACCOUNT = JSON.stringify(validAccount);
  assert.deepEqual(getFcmConfigStatus(), {
    configured: true,
    mode: 'fcm_v1',
    projectId: 'ecclesia-1e478',
  });
});

test('accepts a Base64-encoded FCM_SERVICE_ACCOUNT value', () => {
  process.env.FCM_SERVICE_ACCOUNT = Buffer.from(JSON.stringify(validAccount), 'utf8').toString('base64');
  assert.equal(getFcmConfigStatus().configured, true);
  assert.equal(getFcmConfigStatus().mode, 'fcm_v1');
});

test('supports the legacy FCM_SERVICE_ACCOUNT_JSON environment variable', () => {
  process.env.FCM_SERVICE_ACCOUNT_JSON = JSON.stringify(validAccount);
  assert.equal(getFcmConfigStatus().configured, true);
});

test('rejects credentials belonging to a different Firebase project', () => {
  process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({ ...validAccount, project_id: 'another-project' });
  assert.deepEqual(getFcmConfigStatus(), {
    configured: false,
    mode: 'sync_fallback',
  });
});

test('falls back safely for malformed credential values', () => {
  process.env.FCM_SERVICE_ACCOUNT = 'not-json-or-valid-base64';
  assert.equal(getFcmConfigStatus().configured, false);
  assert.equal(getFcmConfigStatus().mode, 'sync_fallback');
});
