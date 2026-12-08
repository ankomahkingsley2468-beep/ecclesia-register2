# Ecclesia Register — Complete Church Register & Management Ecosystem

Offline-first, multi-church management platform built for churches in Ghana and internationally.

## Repository Structure
- `server.ts` & `backend/` — Express REST API, `node:sqlite` relational database, `scrypt` auth, multi-church isolation, sync engine, backup/restore.
- `src/` — Responsive React + TypeScript + Tailwind CSS application covering Super Admin, Church Admin, Pastor, Finance Officer, Secretary, Department Leaders, and Member interfaces.
- `database/` — Relational SQLite/PostgreSQL schema and idempotent migrations.
- `android/` — Native Kotlin + Jetpack Compose + Room SQLite + CameraX QR Android application project.
- `windows/` — Native Windows Electron + SQLite + NSIS `ChurchManagement-Setup.exe` desktop project.
- `speech-recognition/` — WhisperFlow (`whisper.cpp`) evaluation and decoupled speech recognition service.
- `bible-library/` — Offline Bible structure and licensing documentation.
- `.github/workflows/` — Automated CI tests, signed Android APK release, and Windows EXE installer workflows.

## Running Locally
```bash
npm install
npm run test
npm run dev
```
Server runs on `http://localhost:3000`. All external services (including Firebase Cloud Messaging) are optional and non-blocking; see [`documentation/FIREBASE_SETUP_GUIDE.md`](documentation/FIREBASE_SETUP_GUIDE.md) and [`documentation/DEPLOYMENT_AND_USER_GUIDE.md`](documentation/DEPLOYMENT_AND_USER_GUIDE.md) to configure live credentials.

