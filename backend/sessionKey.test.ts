import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveSessionSigningKey } from './sessionKey';

test('resolveSessionSigningKey prioritizes SESSION_SECRET and otherwise persists a stable local key across restarts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-session-key-'));
  const keyFilePath = path.join(tmpDir, '.ecclesia-session.key');
  try {
    const explicit = resolveSessionSigningKey({
      envSecret: 'custom-prod-secret-value',
      keyFilePath,
      nodeEnv: 'production',
    });
    assert.equal(explicit, 'custom-prod-secret-value');
    assert.equal(fs.existsSync(keyFilePath), false, 'explicit SESSION_SECRET should not create fallback key file');

    const first = resolveSessionSigningKey({ envSecret: '', keyFilePath, nodeEnv: 'development' });
    assert.ok(first.length >= 64, 'generated hex key should be 64 chars (256-bit)');
    assert.equal(fs.existsSync(keyFilePath), true);

    const second = resolveSessionSigningKey({ envSecret: '', keyFilePath, nodeEnv: 'development' });
    assert.equal(second, first, 'subsequent restarts must load the exact same persisted key');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
