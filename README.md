# Ecclesia Register — Complete Church Register & Management Ecosystem

Offline-first, multi-church management platform built for churches in Ghana and internationally.

## Repository Structure
- `server.ts` & `backend/` — Express REST API, SQLite-compatible local/remote libSQL database, `scrypt` auth, multi-church isolation, sync engine, backup/restore.
- `src/` — Responsive React + TypeScript + Tailwind CSS application covering Super Admin, Church Admin, Pastor, Finance Officer, Secretary, Department Leaders, and Member interfaces.
- `database/` — Relational SQLite/PostgreSQL schema and idempotent migrations.
- `android/` — Native Kotlin + Jetpack Compose + Room SQLite + CameraX QR Android application project.
- `windows/` — Native Windows Electron + SQLite + NSIS `ChurchManagement-Setup.exe` desktop project.
- `speech-recognition/` — WhisperFlow (`whisper.cpp`) evaluation and decoupled speech recognition service.
- `bible-library/` — Offline Bible structure and licensing documentation.
- `.github/workflows/` — Automated CI tests, signed Android APK release, and Windows EXE installer workflows.

## Hosted Backend Setup (Render + Turso/libSQL)\n- The API can use a remote libSQL database when both `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are configured. The existing SQLite-style query API and migration history are retained.\n- A Render Blueprint is provided in `render.yaml`. Create a compatible remote libSQL database first, then provide its URL and token as Render environment variables.\n- Render's free web service sleeps when idle and its local filesystem is temporary. Do not store the live church database in the Render filesystem; use the configured remote database. Free hosting is suitable for testing, not a guarantee of production uptime.\n- Set `SESSION_SECRET` (Render generates one from the Blueprint), keep `DISABLE_DEMO_LOGIN=true`, and never commit database tokens or service credentials.\n- The remote database is not automatically provisioned by this repository. Create it in the database provider and enter its URL/token in Render's private environment settings.\n\n## Running Locally
```bash
npm install
npm run test
npm run dev
```
Server runs on `http://localhost:3000`. All external services (including Firebase Cloud Messaging) are optional and non-blocking; see [`documentation/FIREBASE_SETUP_GUIDE.md`](documentation/FIREBASE_SETUP_GUIDE.md) and [`documentation/DEPLOYMENT_AND_USER_GUIDE.md`](documentation/DEPLOYMENT_AND_USER_GUIDE.md) to configure live credentials.

