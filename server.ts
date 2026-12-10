import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { getDb } from './backend/db';
import { seedDatabaseIfEmpty } from './backend/seed';
import { resolveSessionSigningKey } from './backend/sessionKey';
import { createApp } from './backend/app';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SIGNING_KEY = resolveSessionSigningKey();
const db = getDb();
seedDatabaseIfEmpty(db);

async function startServer() {
  const app = createApp({
    db,
    sessionSigningKey: SESSION_SIGNING_KEY,
  });

  // ── VITE / STATIC SERVING ───────────────────────────────────────────────────
  const srcAssetsDir = path.resolve(process.cwd(), 'src', 'assets');
  if (fs.existsSync(srcAssetsDir)) {
    app.use('/src/assets', express.static(srcAssetsDir));
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ecclesia Register server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
