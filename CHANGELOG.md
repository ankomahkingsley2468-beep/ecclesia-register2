# Changelog

## [1.0.7] - 2026-12-23
- Added 20 curated Christian wallpaper discovery shortcuts that open matching Google Images searches; users choose and download images themselves.
- Added secure gallery image selection with file-type, size and dimension validation, app-private IndexedDB persistence, preview, apply and remove controls.
- Added custom photo wallpaper rendering with a readability overlay while preserving separate solid-colour and gradient themes.
- Fixed USFM word-field parsing so Strong's identifiers and morphology metadata are removed without losing visible scripture words; added parser self-tests and a per-verse markup leak guard.
- Replaced the full-screen Android font selector with a compact, scrollable font menu that previews each option in its real typeface.
- Warmed and reused the offline TinyVoca worker between readings and added background Kokoro model initialization to reduce first-play delay.
- Added Study Retake controls while preserving the previous score.
- Preserved existing Bible content, progress, narrator choices, Android identity and permanent release signing configuration.

## [1.0.5] - 2026-12-21
- Prevented repeated offline edits to the same Secretary Note from creating duplicate sync queue entries.
- Paused automatic retries for known Secretary Note version conflicts while preserving unrelated retry behavior.
- Added side-by-side review of phone and server note copies, with keep-phone, keep-server, and combine actions.
- Rebased approved offline note resolutions on the latest server version and archived the offline copy before accepting the server copy.
- Preserved existing app identity, church data, and permanent Android signing configuration.

## [1.0.4] - 2026-12-21
- Added Android on-device streaming English dictation with interim transcript updates; retained offline Whisper fallback.
- Added separate Website, Open Ecclesia / Sign in, and latest Android download share links.
- Added stable latest Windows installer download route.
- Made permanent Android and Windows download URLs resolve to the latest approved GitHub Release assets.
- Preserved existing Android package identity and permanent release signing configuration.

## [1.0.0] - 2026-12-07
- Initial full-stack release of Ecclesia Register multi-church management ecosystem.
- Added multi-church onboarding, strict church isolation, and role-based access control across 7 role tiers.
- Added offline-first IndexedDB + SQLite synchronization engine with duplicate prevention.
- Added QR code membership cards, jsQR attendance scanning, and bulk CSV/XLSX import.
- Added custom income/expense categories, audit-logged financial corrections, and PDF/XLSX/CSV/DOCX exports.
- Added member invitation links, public referral landing pages, and official app download sharing.
- Added Offline Holy Bible (English KJV + Akan/Twi starter & authorized JSON import).
- Added Secretary Digital Notepad, Meeting Minutes, and WhisperFlow-inspired speech-to-text module.
- Added 10+ department-specific leadership dashboards and Pastor Central Leadership Reporting.
- Added Android Kotlin/Room source, Windows Electron/NSIS source, and GitHub Actions release workflows.
