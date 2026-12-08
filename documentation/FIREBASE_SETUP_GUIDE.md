# Ecclesia Register — Complete Firebase & Cloud Messaging (FCM) Setup Guide

Ecclesia Register uses **Firebase Cloud Messaging (FCM)** for real-time church-scoped push notifications while maintaining **offline-first Room/IndexedDB storage and automatic in-app synchronization** so the app never blocks or fails if any Firebase credential is omitted.

---

## Project Identifiers Currently Linked

- **Firebase Project ID**: `ecclesia-1e478`
- **Firebase Project Number / Sender ID**: `29719770360`
- **Firebase Storage Bucket**: `ecclesia-1e478.firebasestorage.app`
- **Firebase Auth Domain**: `ecclesia-1e478.firebaseapp.com`
- **Android Application Package ID**: `org.ecclesiaregister.app`

---

## Summary of Where Each Credential Goes

| Credential / File | Required For | Secret / Public | Where to Obtain | Where to Configure |
|---|---|---|---|---|
| `FCM_SERVICE_ACCOUNT` | Backend Firebase Admin SDK push (`firebase-admin`) | **Private Secret** (Server only) | Firebase Console → Project Settings → Service accounts → Generate new private key | AI Studio Secrets / Server `.env` (`FCM_SERVICE_ACCOUNT=...`) |
| `android/app/google-services.json` | Native Android APK FCM (`com.google.gms.google-services`) | **Local Config** (Gitignored) | Firebase Console → Project Settings → Your apps → Android (`org.ecclesiaregister.app`) | Place at `android/app/google-services.json` locally |
| `GOOGLE_SERVICES_JSON_BASE64` | GitHub Actions Android APK build | **GitHub Secret** | `base64 -w 0 android/app/google-services.json` | GitHub Repo → Settings → Secrets and variables → Actions |
| `VITE_FIREBASE_API_KEY` | Web/PWA FCM browser push | Public Web Config | Firebase Console → Project Settings → General → Your apps → Web App (`firebaseConfig.apiKey`) | AI Studio Secrets / `.env` / GitHub Actions Vars |
| `VITE_FIREBASE_APP_ID` | Web/PWA FCM browser push | Public Web Config | Firebase Console → Project Settings → General → Your apps → Web App (`firebaseConfig.appId`) | AI Studio Secrets / `.env` / GitHub Actions Vars |
| `VITE_FIREBASE_VAPID_KEY` | Web/PWA FCM Web Push certificate | Public Web Config | Firebase Console → Project Settings → Cloud Messaging → Web Push certificates | AI Studio Secrets / `.env` / GitHub Actions Vars |
| `API_BASE_URL` | Android APK connecting to live backend API | Build Variable | Your deployed backend `https://...` URL | GitHub Repo → Settings → Secrets and variables → Actions → Variables |

> **Security Rule**: Never commit `FCM_SERVICE_ACCOUNT`, `.env`, `android/app/google-services.json`, or release `.jks` keystores to Git. Never prefix `FCM_SERVICE_ACCOUNT` with `VITE_`.

---

## 1. Server Backend (`FCM_SERVICE_ACCOUNT`)

The Express backend initializes `firebase-admin` in `backend/fcmService.ts`.

1. Open [Firebase Console](https://console.firebase.google.com/) and select project **`ecclesia-1e478`**.
2. Click the gear icon → **Project settings** → **Service accounts**.
3. Under **Firebase Admin SDK**, click **Generate new private key** and download the `.json` file.
4. Set **`FCM_SERVICE_ACCOUNT`** in your server environment (AI Studio Secrets or untracked `.env`):
   - Paste either the single-line JSON string **or** its base64-encoded value (`base64 -w 0 service-account.json`).
5. Restart the server. `GET /api/notifications/status` will automatically switch from `sync_fallback` to `fcm_admin_v1`.

**Fallback when absent**: Server starts normally, saves announcements to SQLite (`announcement_deliveries`), and automatically delivers them to members on login, reconnect, or background sync (`delivered_in_app`).

---

## 2. Web / PWA Browser Push (`VITE_FIREBASE_*`)

Defaults for `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_STORAGE_BUCKET`, and `VITE_FIREBASE_MESSAGING_SENDER_ID` are already embedded for `ecclesia-1e478` in `src/services/firebaseClient.ts` and `.env.example`.

To enable Web/PWA background push notifications via `public/firebase-messaging-sw.js`:

1. In **Firebase Console** (`ecclesia-1e478`) → **Project settings** → **General** → **Your apps**, click **Add app (`</>`)** (Web) if none exists.
2. Copy `apiKey` → set **`VITE_FIREBASE_API_KEY`**.
3. Copy `appId` (`1:29719770360:web:...`) → set **`VITE_FIREBASE_APP_ID`**.
4. Open the **Cloud Messaging** tab → **Web configuration** → **Web Push certificates** → click **Generate key pair** → set **`VITE_FIREBASE_VAPID_KEY`**.

**Fallback when absent**: Web/PWA members receive instant announcements via automatic in-app sync and IndexedDB offline caching without any console errors.

---

## 3. Android APK (`android/app/google-services.json` & GitHub Actions)

The Android project (`org.ecclesiaregister.app`) uses:
- `android/build.gradle.kts` (`com.google.gms.google-services` `4.4.2`)
- `android/app/build.gradle.kts` (`firebase-bom:33.5.1`, `firebase-messaging-ktx`, safe plugin guard when `google-services.json` is absent)
- `android/app/src/main/java/org/ecclesiaregister/app/ChurchMessagingService.kt` (church-isolated background push + Room SQLite persistence)
- `android/app/src/main/java/org/ecclesiaregister/app/MainActivity.kt` (WorkManager offline sync + `SyncWorker` + notification deep-link handling)

### GitHub Actions Secrets & Variables
In your GitHub Repository → **Settings** → **Secrets and variables** → **Actions**:

- **Secrets**:
  - `GOOGLE_SERVICES_JSON_BASE64`: `base64 -w 0 android/app/google-services.json`
  - `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` *(optional; unsigned APK still builds if omitted)*
- **Variables**:
  - `API_BASE_URL`: Your production backend URL (e.g. `https://your-ecclesia-server.run.app`) so `MainActivity` and `SyncWorker` register device FCM tokens and sync announcements with your live server.

---

## 4. Multi-Church Isolation & Offline Resilience Guarantees

- **Strict Church Isolation**: Every FCM payload includes `churchId`. The backend filters push tokens strictly by `church_id`, Android `ChurchMessagingService` rejects payloads where `activeChurchId != payloadChurchId`, Web foreground listeners filter via `isValidFcmPayloadForChurch`, and `public/firebase-messaging-sw.js` checks `SET_ACTIVE_CHURCH` stored in Cache Storage before displaying background notifications.
- **Offline Availability**: Published announcements cached on the device remain readable offline; offline `"Mark as Read"` actions queue locally (`sync_queue` on Android, IndexedDB on Web) and synchronize automatically on reconnect.
