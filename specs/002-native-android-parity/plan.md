# Implementation Plan: Native Android Feature Parity

## Architecture

Retain Kotlin + Jetpack Compose and the existing Room database. Introduce a small, testable feature architecture around the current app rather than replacing its working entry points:

- **UI:** Compose screens, navigation destinations, state holders, and reusable components.
- **Domain:** typed models, use cases, role/permission checks for presentation, and sync contracts.
- **Data:** Room DAOs/entities, API clients, repositories, and sync queue adapters.
- **Platform:** camera/QR, microphone/dictation, file export, notifications, and background work.

The backend remains authoritative for authentication and authorization. Local role checks only shape the interface; every server mutation must still be authorized by the API.

## Compatibility strategy

1. Keep `org.ecclesiaregister.app`, `ecclesia_local.db`, existing preference keys, and current entity definitions compatible.
2. Keep Room schema version 3 until a real feature requires new persisted data.
3. For each schema addition, add a forward-only Room migration and migration tests before wiring the UI.
4. Preserve existing member and announcement synchronization paths.
5. Do not introduce a WebView dependency or remote-only feature shell.

## Delivery stages

### Stage A — Build and app foundation
- Add a dedicated unsigned Android debug CI workflow.
- Confirm the current native source compiles.
- Extract navigation and session state from the large activity without changing behavior.
- Add a testable role/permission mapping based on backend roles.
- Add app-level loading, offline, and sync status presentation.

### Stage B — Members and attendance
- Complete member list, detail, search, registration/editing, QR identity, and attendance workflows.
- Reuse backend routes and schemas; inspect contracts before implementing each mutation.
- Add offline queue support only where the backend sync contract supports the entity type.

### Stage C — Finance and departments
- Add income/offering, expenses, categories, receipts, transaction history, department views, and role restrictions.
- Verify totals against backend-calculated reports rather than trusting client-only calculations.

### Stage D — Secretary and Bible
- Add local-first notes and meeting minutes.
- Implement live dictation with explicit microphone permission and partial-result UI.
- Bring Bible reading, available content, themes, and speech controls into Compose.
- Do not advertise downloadable neural voices unless actual model files, licenses, storage, and playback are integrated and tested.

### Stage E — Ministry, reports, backup, and settings
- Add ministry workflows and report views.
- Implement genuine PDF export/print and backup/restore validation.
- Ensure secrets and session tokens are excluded from user exports and backup payloads.

### Stage F — Hardening and release readiness
- Run unit, migration, role, church-isolation, offline-sync, and UI tests.
- Build debug APK in CI and verify installation/update behavior on physical devices.
- Verify Windows and web regression suites.
- Build a release APK only through the existing permanent-keystore workflow after explicit release approval.

## Performance

- Use coroutines and IO dispatchers for database, network, file, and model operations.
- Avoid loading full church datasets into Compose state; use paged/filtered queries where practical.
- Keep camera, speech, and Bible speech engines lifecycle-aware and release resources on disposal.
- Keep AI speech models optional and lazily loaded; do not preload large models during app startup.

## Risks and mitigations

- **Existing app is concentrated in MainActivity:** refactor in small behavior-preserving commits with a compile/test gate after each extraction.
- **Backend routes may differ from assumptions:** inspect route schemas and existing React service calls before writing Android clients.
- **Offline conflicts:** use server versioning and explicit conflict states; never overwrite pending local data silently.
- **Legacy database:** preserve schema and write migration tests before adding entities.
- **Release signing:** keep all signing secrets out of debug validation and preserve existing release workflow.

## Verification gates

Every stage must pass:
1. Android debug compilation.
2. Android unit tests.
3. Existing web/backend CI.
4. Targeted tests for new functionality.
5. A documented manual device check for hardware-dependent features.
