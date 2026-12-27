# Tasks: Ecclesia Unified Church Platform

Tasks are intentionally sequenced. Mark a task complete only with evidence from the exact commit/build tested.

## Phase 1 — Baseline and safety
- [ ] P1.1 Record the selected feature-branch base SHA and compare it with main.
- [ ] P1.2 Inspect current CI failure logs and reproduce the failing web/Android asset build.
- [ ] P1.3 Record package IDs, Android manifest/applicationId, Windows app identity, and update compatibility.
- [ ] P1.4 Verify the permanent release certificate fingerprint using the authorised signing workflow; do not expose key material.
- [ ] P1.5 Record baseline startup, Bible-open, narrator-load, and first-audio timings on supported devices.
- [ ] P1.6 Inventory existing data tables, migrations, APIs, offline queue entities, and current test coverage.

## Phase 2 — Specification and data model
- [ ] P2.1 Produce role-permission matrix for all current roles and department officer roles.
- [ ] P2.2 Map church/campus/department/group/member relationships and enforce tenant boundaries.
- [ ] P2.3 Map financial entities, audit requirements, approvals, and report dimensions.
- [ ] P2.4 Map events, volunteers, service planning, communications, media, and member portal entities.
- [ ] P2.5 Add only justified additive migrations with migration and rollback/recovery tests.

## Phase 3 — Core church operations
- [ ] P3.1 Audit and improve member/family/visitor workflows without removing existing fields or history.
- [ ] P3.2 Verify department boards and officer permissions end-to-end.
- [ ] P3.3 Add or improve group, event, calendar, and registration workflows.
- [ ] P3.4 Add volunteer scheduling and worship/service planning where missing.
- [ ] P3.5 Add backend/API tests for every new permission-sensitive operation.

## Phase 4 — Finance and reporting
- [ ] P4.1 Audit income, expenses, tithes, offerings, funds, and category workflows.
- [ ] P4.2 Implement missing budget, approval, and reconciliation flows.
- [ ] P4.3 Verify immutable correction/audit history and finance role boundaries.
- [ ] P4.4 Test PDF, DOCX, spreadsheet, CSV, receipt, and print outputs.
- [ ] P4.5 Reconcile report totals against source transactions using deterministic fixtures.

## Phase 5 — Member engagement and media
- [ ] P5.1 Audit announcement targeting and member notification preferences.
- [ ] P5.2 Verify group communications and member self-service access controls.
- [ ] P5.3 Audit event registration, reminders, and follow-up workflows.
- [ ] P5.4 Add or improve sermon/media library metadata and publishing controls.
- [ ] P5.5 Verify offline-safe reading and media metadata behaviour.

## Phase 6 — Bible and speech reliability
- [ ] P6.1 Reproduce Bible section crash with device logs and isolate the failing screen/service.
- [ ] P6.2 Reproduce AI voice silent playback and trace model, synthesiser, audio output, and lifecycle states.
- [ ] P6.3 Keep the approved two AI narrator voices and device TTS fallback; remove no working voice without evidence.
- [ ] P6.4 Test model integrity, download resume, load timeout, memory pressure, audio focus, interruption, and release cleanup.
- [ ] P6.5 Fix theme propagation and persistence across all Bible reader screens.
- [ ] P6.6 Measure and improve startup, Bible open, model load, and first-audio latency.

## Phase 7 — Offline-first sync and resilience
- [ ] P7.1 Test offline create/update/delete and later replay for every supported entity.
- [ ] P7.2 Test idempotency, retries, conflict resolution, version matching, and duplicate prevention.
- [ ] P7.3 Test simultaneous edits from two devices and deterministic recovery.
- [ ] P7.4 Test backup integrity, restore validation, and interrupted restore recovery.
- [ ] P7.5 Run cross-tenant negative tests for sync, backup, search, reports, and media.

## Phase 8 — Cross-platform integration and accessibility
- [ ] P8.1 Verify Android package ID remains `org.ecclesiaregister.app`.
- [ ] P8.2 Verify Windows application ID remains `org.ecclesiaregister.desktop`.
- [ ] P8.3 Verify Android update compatibility and permanent release signing certificate.
- [ ] P8.4 Verify shared workflows on web, Android, and Windows.
- [ ] P8.5 Test responsive layouts, keyboard navigation, accessible labels, and contrast.
- [ ] P8.6 Verify official logo and existing church-specific features remain intact.

## Phase 9 — Verification and candidate handoff
- [ ] P9.1 Run TypeScript lint and production web build.
- [ ] P9.2 Run all unit and backend tests.
- [ ] P9.3 Run browser E2E tests and export/print tests.
- [ ] P9.4 Build Android debug APK and inspect packaged ABIs.
- [ ] P9.5 Build Windows desktop installer/test bundle on Windows runner.
- [ ] P9.6 Review CI results on the exact candidate SHA; fix failures and rerun.
- [ ] P9.7 Produce test evidence, known limitations, and physical-device checklist.
- [ ] P9.8 Do not merge, deploy, or publish a release APK without explicit user approval.

## Definition of done

A phase is complete only when its implementation, tests, and review evidence are committed to this feature branch. The whole upgrade is not complete until every applicable P0/P1 acceptance criterion passes on the exact candidate commit and required physical-device checks are documented.
