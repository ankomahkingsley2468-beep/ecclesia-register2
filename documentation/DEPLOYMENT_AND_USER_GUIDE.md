# Ecclesia Register — Deployment, GitHub Release & Administrator Guide

## 1. Backend & Web Deployment
- Run `npm install && npm run build && npm start` (runs Express + SQLite on port 3000).
- Set `SESSION_SECRET`, `DISABLE_DEMO_LOGIN=true` (recommended for live production), and optional `GITHUB_RELEASE_REPO` in environment variables.
- Database migrations run automatically on startup via `backend/db.ts`, preserving existing church records across upgrades.

## 2. Automated GitHub Releases (Android APK & Windows EXE)
1. Create a GitHub repository (e.g. `Church-Management-System`) and push this codebase.
2. Add repository secrets for Android release signing:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
   *(Keep your release keystore safely backed up forever—never change `applicationId` `org.ecclesiaregister.app` or signing key after release.)*
3. Publish a GitHub Release tagged `v1.0.0`.
4. GitHub Actions automatically runs:
   - `.github/workflows/android-release.yml` -> builds, signs, and attaches `ChurchManagement.apk`.
   - `.github/workflows/windows-release.yml` on `windows-latest` -> builds and attaches `ChurchManagement-Setup-1.0.0.exe`.

## 3. Administrator Quick Guide
- **Onboard Church**: Click "Onboard New Church", fill church details, and sign in as Church Administrator.
- **Customize Logo**: Go to Settings and click the church emblem to upload, crop, or rotate your logo.
- **Share Member App vs Church Invite**:
  - Use **Settings -> SHARE MEMBER APP DOWNLOAD LINK** to share the official app download page/QR.
  - Members use **Invite Someone** in the Member App to send personal church referral links.
- **Custom Finance Categories**: Use `+ ADD NEW INCOME CATEGORY` and `+ ADD NEW EXPENSE CATEGORY` inside Finance.
- **Offline Operation**: Records created while offline save in IndexedDB/SQLite and synchronize automatically when internet returns.
