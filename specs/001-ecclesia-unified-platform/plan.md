# Implementation Plan: Ecclesia Unified Church Platform

## Architecture guardrails

- Retain the existing React 19 + TypeScript + Vite web UI, Express API, SQLite/libSQL data model, IndexedDB offline store, Kotlin/Jetpack Compose Android shell, and Electron Windows shell.
- Extend existing services and migrations; avoid parallel duplicate systems.
- Backend remains the authority for authentication, tenant isolation, RBAC, financial permissions, audit history, and sync validation.
- Use additive, idempotent database migrations with rollback/recovery notes.
- Keep network integrations optional; local core workflows must continue offline.
- Keep AI features behind explicit user actions and deterministic fallbacks.
- Use existing GitHub Actions workflows for CI; do not trigger publishing workflows as part of verification.

## Research and design

1. Review Craft Anything repository documentation and install/doctor requirements.
2. Use Clean-room mode to inspect the five public competitor experiences and record workflow evidence.
3. Build a capability matrix: observed workflow, Ecclesia equivalent, gap, implementation path, tests, licence/asset notes.
4. Inspect Ecclesia's current source and issue history before changing a module.
5. Use existing component and service patterns unless there is a measured reason to refactor.

## Nine delivery phases

### Phase 1 — Baseline and safety
- Capture exact branch/commit, working tree assumptions, current CI results, package IDs, migration state, and release certificate fingerprint verification procedure.
- Reproduce existing failures before changes.
- Record baseline performance for startup, Bible open, narrator initialisation, and first audio.
- Protect production data and release credentials.

### Phase 2 — Specification and data model
- Map all existing roles, modules, tables, API routes, and offline entities.
- Identify missing entities only from verified requirements.
- Add a permission matrix and data-retention/audit rules.
- Design additive migrations and tenant-isolation tests.

### Phase 3 — Core church operations
- Improve member/family records, visitors, departments, groups, events, calendars, volunteer scheduling, and worship/service planning.
- Reuse existing member and department data.
- Add backend-enforced permissions and audit events.

### Phase 4 — Finance and reporting
- Validate chart/categories, funds, budgets, income/expense workflows, approvals, reconciliation, receipts, and exports.
- Add report consistency tests and print/export regression tests.
- Do not change historical financial values.

### Phase 5 — Member engagement and media
- Improve announcements, groups, notification preferences, member portal, event registration, sermon/media library, and publishing controls.
- Ensure member access is limited to their own and explicitly shared data.

### Phase 6 — Bible and speech reliability
- Investigate crash and silent playback using reproducible traces.
- Validate exactly two supported AI voices plus device voice fallback.
- Test audio lifecycle, interruption, focus, model download integrity, memory pressure, and unavailable-model paths.
- Fix theme consistency, reading settings, and startup/playback latency based on measurements.

### Phase 7 — Offline-first sync and resilience
- Verify queue idempotency, version conflicts, retry/backoff, duplicate handling, local persistence, and multi-device reconciliation.
- Test backup/restore integrity and partial-failure recovery.
- Ensure no sensitive data leaks between churches or roles.

### Phase 8 — Cross-platform integration and accessibility
- Verify Android, Windows, and web share the same business rules and compatible data.
- Check small-screen and desktop layouts, keyboard navigation, screen-reader labels, and readable contrast.
- Preserve app IDs, update path, branding, and release signing identity.

### Phase 9 — Verification and candidate handoff
- Run lint, unit, API, browser E2E, Android debug build, Windows build, migration, sync, and export checks.
- Review CI on the exact candidate SHA and fix all regressions.
- Produce a change summary, known limitations, test evidence, and manual-device checklist.
- Stop before merge, production deployment, or release APK publication pending explicit approval.

## Risks and controls

| Risk | Control |
|---|---|
| Existing records damaged by schema change | Additive migrations, backups, migration tests, no destructive migration |
| Cross-church data exposure | Backend tenant scoping and negative API tests |
| Offline edits overwritten | Versioned sync, idempotency keys, conflict recovery tests |
| Bible playback crash or silence | Device-level lifecycle tests and deterministic fallback |
| Performance regression | Baselines and repeatable timing checks |
| Signing identity lost | Never regenerate/replace release key; verify certificate fingerprint |
| Scope becomes untestable | Deliver phase by phase; every feature has acceptance tests |
| Competitor IP copied | Clean-room research and original implementation |

## Current environment limitation

The GitHub connector can inspect and edit repository content and inspect workflow metadata, but it does not provide a local shell, Android device, Windows runner, or the user's installed Craft Anything desktop app. Therefore it cannot itself clone/run Craft Anything, install dependencies, compile this project locally, or perform physical-device validation. Those checks must be executed by a connected coding/build environment or the repository's GitHub Actions runners. Do not claim these tests passed without their actual results.
