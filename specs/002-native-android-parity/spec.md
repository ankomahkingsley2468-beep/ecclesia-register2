# Specification: Native Android Feature Parity

**Status:** Approved implementation direction — native Kotlin/Jetpack Compose  
**Target:** Existing Android application `org.ecclesiaregister.app`  
**Parent work:** Ecclesia Register 2.0

## Problem

The native Android application currently provides authentication, cached members, announcements, and background synchronization. The shared React/Windows application contains additional church-management capabilities that are not yet available in the native Android experience. Android must gain these capabilities without replacing the existing app, losing local records, weakening offline operation, or breaking signed upgrades.

## Goals

1. Deliver a coherent native Android experience for the existing Ecclesia Register feature set.
2. Keep Room as the local source of truth for cached and pending offline data.
3. Preserve existing sign-in/session behavior, church isolation, announcements, members, and sync queue.
4. Add features incrementally with explicit role authorization and church scoping.
5. Ensure every visible action is implemented, tested, and connected to a real data source; no placeholder or fake controls.
6. Support reliable synchronization and conflict handling when connectivity returns.
7. Keep the app responsive on modest Android devices.

## Non-goals

- Replacing the native application with a remote-only WebView.
- Rebuilding the app from scratch.
- Changing the Android application ID, release signing identity, or backend production deployment.
- Removing or silently resetting existing Room data.
- Introducing unrelated product features.

## Required feature areas

- Home/dashboard and role-aware navigation.
- Member directory, member details, registration/editing, QR membership identity, and search.
- Attendance: QR/manual check-in, event/session selection, duplicate prevention, and authorized corrections.
- Finance: income/offering, expenses, categories, receipts, transaction history, and permission controls.
- Departments and leadership workspaces.
- Secretary workspace: notes, meeting minutes, and live speech dictation with clear permission handling.
- Bible: available licensed English and Akan/Twi content, reading progress, themes, and speech playback that reports unavailable voices honestly.
- Ministry Hub: supported planning and care workflows.
- Reports and export/print workflows with verified PDF output.
- Backup and restore with validation, confirmation, and safe recovery.
- Account, church, sync, and application settings.

## Functional requirements

- Every record read or mutation must be scoped to the active church on both client and server.
- UI visibility is not a substitute for backend authorization.
- Role permissions must match the existing backend RBAC rules; the client must not invent broader permissions.
- Offline-capable operations must be stored locally and queued with stable IDs, timestamps, and version metadata.
- Sync must be idempotent, preserve pending local changes, and expose unresolved conflicts rather than silently overwriting data.
- A user must be able to identify the last successful sync and pending changes.
- Existing announcement and member flows must continue to work throughout the migration.
- New Room schema changes must use additive, tested migrations. Destructive migration is prohibited.
- The app must remain usable with no network after the relevant data has been cached.
- Network-only operations must clearly communicate that connectivity is required.

## Data protection and compatibility

- Preserve `org.ecclesiaregister.app`, current session preference keys, current Room database name, and all existing Room entities.
- Do not change the permanent release keystore or signing configuration.
- Do not expose session tokens in logs, exports, crash reports, or backup files.
- Never add Ghana Card or NHIS fields.
- Preserve church records and existing feature behavior.
- Any new sensitive permission must be requested only when the user invokes the feature, with an explanation.

## Quality requirements

- Compose screens must have loading, empty, error, offline, and success states as applicable.
- Long-running work must not block the main thread.
- Accessibility: content descriptions, scalable text, adequate touch targets, and clear contrast.
- Tests must cover repository logic, role restrictions, church isolation, migration behavior, offline queueing, and critical UI flows.
- No release claim is permitted without a build and artifact verification.

## Acceptance criteria

- The native app builds in CI using a debug build without requiring release secrets.
- Existing Room v3 data can be opened and retained; all future schema upgrades have migration tests.
- Each delivered feature is backed by real repository/API behavior and has automated tests.
- Offline reads and supported offline writes function without connectivity.
- Reconnection sync is idempotent and does not lose local changes.
- Role and church isolation tests pass.
- Existing sign-in, members, announcements, and notification deep-link flows remain operational.
- Release builds continue to require the existing permanent signing credentials; no debug-signed release is produced.
