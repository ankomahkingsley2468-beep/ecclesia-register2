# Ecclesia Register 2.0 — Production Release & Installation Instructions

This document outlines the production release architecture, GitHub Actions workflows, environment variable configurations, secret management, backup/recovery procedures, and installation instructions for Ecclesia Register 2.0 across Web, Android, and Windows platforms.

---

## 1. Supported Platforms & Application Identities
- **Android Application ID**: `org.ecclesiaregister.app`
- **Windows Application Identity**: `org.ecclesiaregister.desktop`
- **Web Frontend**: React 19 / Vite SPA hosted on cloud infrastructure (e.g., Google Cloud Run / Firebase Hosting).
- **Backend API**: Node.js Express server with SQLite (`node:sqlite`) running on secure HTTPS.

---

## 2. Production Environment Variables & Secret Management

Never commit production secrets or signing keys to version control. Set the following environment variables in your production server environment (e.g., Cloud Run / `.env`) and GitHub Actions Secrets:

### Backend / Server Environment Variables
- `PORT`: Server port (default: 3000)
- `CHURCH_DB_PATH`: Absolute path to SQLite database file (default: `church_ecosystem.db`)
- `SESSION_SECRET`: Cryptographically strong random secret string for session signing (if omitted, falls back to local key persistence).
- `FCM_SERVICE_ACCOUNT_JSON` (or `GOOGLE_SERVICE_ACCOUNT_JSON`): Base64-encoded or raw JSON string for Firebase Admin SDK service account credentials to power Firebase Cloud Messaging (FCM) push notifications.
- `API_BASE_URL`: Public HTTPS URL of the backend server (used for mobile and desktop client synchronization).

### GitHub Actions Secrets (Required for Automated Releases)
- `ANDROID_KEYSTORE_BASE64`: Base64-encoded release keystore file (`release-keystore.jks`) for signing Android APKs with permanent release identity.
- `ANDROID_KEYSTORE_PASSWORD`: Password for the Android keystore.
- `ANDROID_KEY_ALIAS`: Key alias inside the Android keystore.
- `ANDROID_KEY_PASSWORD`: Password for the specific key alias.
- `GOOGLE_SERVICES_JSON_BASE64`: Base64-encoded `google-services.json` file for FCM integration in `org.ecclesiaregister.app`.

---

## 3. Automated Release Workflows

### A. Android Signed Release APK (`.github/workflows/android-release.yml`)
- Triggered on published GitHub releases or manual workflow dispatch (`workflow_dispatch`).
- Sets up Java 17 and Android SDK build tools.
- Decodes `ANDROID_KEYSTORE_BASE64` and `GOOGLE_SERVICES_JSON_BASE64` securely into build directories.
- Compiles signed release APK (`gradle assembleRelease --no-daemon`).
- Generates artifact `ChurchManagement-APK` and attaches `ChurchManagement.apk` to the GitHub release.

### B. Windows EXE Installer (`.github/workflows/windows-release.yml`)
- Triggered on published GitHub releases or manual workflow dispatch (`workflow_dispatch`).
- Runs full test suite and typechecks (`npm test`, `npm run lint`).
- Bundles React frontend (`npm run build`) and compiles embedded Express backend (`npm run build:windows-bundle`).
- Downloads Whisper.cpp x64 engine binaries (`whisper-cli.exe` and DLLs) from official ggml-org releases.
- Packages Windows NSIS Installer (`ChurchManagement-Setup-1.0.0.exe`).
- Generates SHA-256 checksum file (`.sha256`) and attaches both to the GitHub release.

---

## 4. Offline Whisper.cpp Speech Engine Integration
- **Engine**: Whisper.cpp (`whisper-cli.exe` on Windows, native binary on Android).
- **Model Management**: Supports downloading GGML model weights (e.g., `tiny.en`, `base.en`, `small.en`) with automatic SHA-256 integrity verification.
- **Languages**: Full offline English speech transcription and experimental Akan/Twi support.
- **Privacy**: Zero audio data leaves the local device; all transcription runs 100% offline.

---

## 5. Database Backup, Recovery & Migrations
- **Automated Schema Migrations**: Handled on server startup via `backend/db.ts` and Room migrations (`EcclesiaLocalDatabase`).
- **Transactional Backups**: Admins can export encrypted database backups via authenticated API endpoints (`/api/backup/export`) and restore securely with transactional rollback safety (`/api/backup/restore`).
- **Data Preservation**: Uninstalls and app upgrades on Windows and Android preserve user data directories (`church_ecosystem_local.db` and Room DB) to prevent accidental data loss.

---

## 6. Installation & Upgrade Instructions

### Android (`org.ecclesiaregister.app`)
1. Download `ChurchManagement.apk` from the GitHub Release page or build locally using Android Studio / Gradle.
2. Install on Android 7.0+ device (grant Microphone and Notification permissions when prompted).
3. Sign in using your church credentials and connect to your church backend URL to cache members, announcements, and sync offline updates.

### Windows (`org.ecclesiaregister.desktop`)
1. Download `ChurchManagement-Setup-1.0.0.exe` from the GitHub Release page.
2. Run the installer to install the desktop application.
3. The app automatically starts its background embedded Express backend (`http://127.0.0.1:3000`), serves the desktop UI securely via loopback CORS, and provides persistent local SQLite storage with online synchronization capabilities.

---

## 7. Test Verification Summary
- **Automated Tests**: 39/39 passing tests (covering authentication, RBAC, church isolation, sync conflict handling, WAV encoding, Whisper.cpp offline transcription, Windows backend packaging, and IPC handlers).
- **Type Checking & Linting**: `tsc --noEmit` passes with zero errors.
