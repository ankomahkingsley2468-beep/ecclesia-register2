import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface SessionKeyOptions {
  envSecret?: string;
  keyFilePath?: string;
  nodeEnv?: string;
}

export function resolveSessionSigningKey(options: SessionKeyOptions = {}): string {
  const configured = (options.envSecret ?? process.env.SESSION_SECRET ?? '').trim();
  if (configured) {
    return configured;
  }

  const dbPath = process.env.CHURCH_DB_PATH || path.resolve(process.cwd(), 'church_ecosystem.db');
  const keyFilePath = options.keyFilePath || path.join(path.dirname(dbPath), '.ecclesia-session.key');
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;

  try {
    if (fs.existsSync(keyFilePath)) {
      const existing = fs.readFileSync(keyFilePath, 'utf8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
    fs.writeFileSync(keyFilePath, `${generated}\n`, { mode: 0o600 });
    if (nodeEnv === 'production') {
      console.warn(
        '[ecclesia-auth] WARNING: SESSION_SECRET is not set in production; generated a local key file for single-node session persistence. Set SESSION_SECRET for multi-instance deployments.'
      );
    }
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}
