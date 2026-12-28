# Ecclesia Register — Google Play Store Readiness Checklist

This document summarizes the verified configuration, required Play Console disclosures, remaining engineering gaps, and release steps for `org.ecclesiaregister.app`.

> **Important:** Google Play submission and approval have **not** been executed from this container. No Java/Gradle/Android SDK toolchain exists here to compile, sign, or verify an AAB/APK binary.

---

## 1. Preserved Identity & Build Configuration

Verified directly from `android/app/build.gradle.kts` and `android/app/src/main/AndroidManifest.xml`:

| Setting | Value | Status |
| --- | --- | --- |
| Application ID / Namespace | `org.ecclesiaregister.app` | Preserved |
| `minSdk` | `24` (Android 7.0) | Verified |
| `compileSdk` / `targetSdk` | `35` (Android 15) | Verified |
| `versionCode` | `1` (increment on every Play upload) | Verified |
| `versionName` | `1.0.0` (bump to `3.0.0` when ready for release tag) | Verified |
| Code shrinking | `isMinifyEnabled = true`, `isShrinkResources = true` | Verified |
| Release signing | Reads `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` from CI secrets | Preserved |
| CI release workflow | `.github/workflows/android-release.yml` | Preserved |
| Windows Desktop ID | `org.ecclesiaregister.desktop` (`deleteAppDataOnUninstall: false`) | Preserved |

---

## 2. Declared Android Permissions & Justification

Every permission in `android/app/src/main/AndroidManifest.xml` must match the Play Console Data Safety form and runtime prompts:

| Permission | Purpose | Play Console Note |
| --- | --- | --- |
| `INTERNET` | Sync church records, authenticate, fetch announcements | Standard network access |
| `ACCESS_NETWORK_STATE` | Detect offline vs online state before running sync worker | Standard network state check |
| `CAMERA` | QR code member attendance check-in (`CameraX` + ML Kit Barcode) | Runtime prompt required; declare camera usage |
| `RECORD_AUDIO` | Voice dictation for secretary notes (must be requested at runtime when used) | Runtime prompt required; explain clearly before prompting |
| `POST_NOTIFICATIONS` | Church announcements via Firebase Cloud Messaging | Runtime prompt required on Android 13+ |

---

## 3. Honest Platform Parity Notes (Before Submitting to Play Store)

1. **Native Android App (`MainActivity.kt`) vs Web/Desktop App**:
   - The native Kotlin/Compose app currently implements Room DB v3 (`members`, `sync_queue`, `announcements`), background `SyncWorker`, authentication, and core announcements/members UI.
   - The upgraded **Offline Bible** (themes, 22 fonts, reading plans, Web Speech TTS), **Ministry Hub** (worship planning, volunteers, sermons, prayer care), **Secretary Live Dictation**, and **Branded PDF/DOCX exports** live in the **shared React/TypeScript web & Windows desktop application**.
   - Before promoting those features as native Android Play Store capabilities, decide whether to port them to Compose/Kotlin or wrap the offline-bundled web app cleanly in a Capacitor/WebView layer (preserving `org.ecclesiaregister.app` and Room data migration).
2. **Release Artifact Format**:
   - Google Play requires an **Android App Bundle (`.aab`)** generated via `./gradlew bundleRelease` in GitHub Actions (not just `.apk`).
   - Enroll in **Play App Signing** using your permanent release keystore as the upload key (or exact existing signing key) so existing users keep upgrade compatibility.
3. **Database & Backup Notice**:
   - Web/Desktop SQLite database is at schema **v6** (additive migration `006_ministry_hub` preserving migrations 1–5).
   - `android:allowBackup="true"` is enabled; consider adding explicit `dataExtractionRules` / `fullBackupContent` to exclude auth tokens or session secrets from cloud auto-backup before production Play release.
4. **Dependency Security Audit (`bun audit` baseline)**:
   - `xlsx@0.18.5` reports high-severity Prototype Pollution and ReDoS advisories. Plan migration to an actively maintained spreadsheet library or keep Excel import restricted to trusted staff uploads with strict validation.
   - `@grpc/grpc-js` (transitive via `firebase` / `firebase-admin`) reports a transitive advisory; track upstream Firebase SDK updates.

---

## 4. Play Console Store Listing & Compliance Checklist

- [ ] **Privacy Policy URL** (public HTTPS page covering account info, church membership records, camera QR scanning, audio dictation, push notifications, and deletion requests).
- [ ] **Account Deletion Mechanism** (Google Play requires an in-app and web path to request account/data deletion).
- [ ] **Data Safety Form**:
  - Personal info: Name, email, phone, address (church membership directory — encrypted in transit via HTTPS).
  - Audio: Collected/processed only on explicit user dictation action.
  - Photos/Media: Optional member profile photo and church logo.
  - No third-party ad SDKs or behavioral tracking declared.
- [ ] **App Content Declarations**: Target audience (Adults/General church members, not child-directed), Content Rating questionnaire, Government/News/Finance declarations (church internal giving records only, no financial services/lending).
- [ ] **Store Graphics**: 512×512 PNG icon, 1024×500 feature graphic, minimum 2 phone screenshots (and tablet screenshots if supporting tablets).
- [ ] **Internal / Closed Testing Track**: Upload signed `.aab` first to Internal Testing, test install, upgrade from previous signed version, offline mode, camera QR scan, notifications, and microphone prompt on physical Android devices (API 24–35).

---

## 5. Exact Environment Blockers Observed

- No `.git` directory exists in this workspace (files are loose workspace files).
- No Java, Gradle, Android SDK (`sdkmanager`), or Windows NSIS toolchain is installed in this container.
- Therefore, signed APK/AAB compilation, Windows installer EXE generation, and physical-device microphone/TTS verification must be executed on GitHub Actions and real test devices.
