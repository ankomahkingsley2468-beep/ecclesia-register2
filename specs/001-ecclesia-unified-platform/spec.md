# Feature Specification: Ecclesia Unified Church Platform

**Branch:** `feat/ecclesia-unified-platform-20261227`  
**Status:** Draft specification  
**Baseline:** Existing Ecclesia Register repository; no rewrite or replacement.

## 1. Purpose

Upgrade Ecclesia Register by combining proven church-management workflows inspired by Rock RMS, Planning Center, ChurchTrac, ChMeetings, and Subsplash into one original, maintainable, offline-first product.

This is a feature and reliability upgrade, not a source-code clone. Competitor research must use public documentation and permitted clean-room observation. Do not copy proprietary source, branding, artwork, text, or protected UI assets. Reuse third-party code only where its licence permits it and preserve required notices.

## 2. Existing product constraints (non-negotiable)

- Preserve all existing church records, member records, financial history, migrations, and update compatibility.
- Preserve Android application ID `org.ecclesiaregister.app`.
- Preserve Windows application ID `org.ecclesiaregister.desktop`.
- Preserve the permanent Android release keystore and signing identity; never replace it with a debug key.
- Preserve the official church logo and existing required features.
- Preserve offline-first operation and conflict-safe synchronisation.
- Preserve the existing repository, architecture, and working implementations; do not rebuild from scratch.
- Keep Rust limited to clearly justified performance-sensitive components.
- Do not merge to `main`, deploy production, publish a release APK, or change release credentials without explicit user approval.
- Do not add Ghana Card or NHIS fields.
- No fake controls, placeholder workflows, or success messages for actions that have not completed.

## 3. Product outcomes

Ecclesia should offer a coherent, role-aware church operations suite across Android, Windows, and web, with a shared data model and predictable offline behaviour.

### P0 — Reliability and data safety

1. Existing Android and web builds compile and pass automated tests.
2. Bible reader opens without crashing; playback failures are handled and reported without crashing the app.
3. The two approved AI narrator voices work end-to-end where supported, with device TTS as a dependable fallback.
4. App startup and Bible playback have measured performance baselines and regression checks.
5. Theme changes apply consistently across Bible reader screens and persist after restart.
6. Sync handles offline edits, retries, duplicate submissions, version conflicts, and recovery without silent data loss.
7. Backup/restore validates integrity before replacing data and preserves church isolation.
8. PDF, DOCX, printing, and logo workflows remain functional.

### P1 — Unified church administration

1. Multi-church and multi-campus administration with strict tenant isolation.
2. Member and family profiles, photos, QR IDs, searchable history, visitor follow-up, and self-service member portal.
3. Role-based access for Super Admin, Pastor, Administrator, Secretary, Finance Officer, Department Leaders/officers, and Members.
4. Department hierarchy including Board Leader, Assistant, Secretary, Organizer, and Treasurer.
5. Attendance for services, events, departments, and groups, including QR/manual workflows and correction audit trails.
6. Events, calendars, registrations, volunteer rostering, worship/service planning, and follow-up workflows.
7. Secretary tools: notepad, meeting minutes, live dictation, document export, and searchable notes.

### P1 — Financial administration

1. Income, expenses, tithes, offerings, donations, funds, categories, budgets, receipts, and approvals.
2. Role-restricted finance access and immutable audit history for corrections.
3. Reconciliation and clear pending-verification states for payment records.
4. Reports by church, campus, fund, department, date range, and category.
5. PDF, spreadsheet, and CSV exports with tested print layouts.

### P1 — Member engagement and digital ministry

1. Announcements, targeted notifications, groups, member messaging, prayer requests, and event reminders.
2. Sermon/media library with metadata and controlled publishing.
3. Branded member-facing experience using Ecclesia identity and church-specific configuration.
4. Offline Bible reading for supported licensed translations and languages, including English and Akan/Twi content where rights permit.
5. Reading plans, bookmarks, notes, adjustable typography/themes, and narration.

### P2 — Automation and insight

1. Configurable follow-up workflows for visitors, absentees, new members, and pastoral care.
2. Dashboards and reports that derive from verified database records.
3. Optional AI assistance for summarising user-authorised meeting notes and drafting reports; users must review before saving or sending.
4. Search across records only within the signed-in user's permissions.
5. Integrations must be optional, observable, and fail safely when unavailable.

## 4. User stories

- As a Pastor, I can see an accurate overview of church growth, attendance, departments, and finance summaries without accessing restricted personal data.
- As a Secretary, I can record minutes, dictate notes live, correct transcripts, and export clean documents.
- As a Finance Officer, I can record and reconcile transactions with approval and audit controls.
- As a Department Leader, I can manage permitted members, schedules, attendance, and reports for my department.
- As a Member, I can view my own profile, announcements, events, groups, and permitted Bible resources.
- As a Super Admin, I can administer multiple churches without cross-tenant data leakage.
- As an offline user, I can continue permitted work and later synchronise safely without losing changes.

## 5. Acceptance criteria

- No existing production data is deleted, rewritten, or migrated destructively.
- Tenant isolation is verified by automated negative tests for every sensitive API family.
- RBAC is enforced by the backend, not merely by hiding UI controls.
- Offline queue replay is idempotent and conflict handling is covered by automated tests.
- Critical workflows have automated unit/API/E2E tests and documented manual device checks.
- Android and Windows identifiers and signing configuration remain unchanged.
- The release certificate fingerprint matches the established permanent key before any release candidate is accepted.
- Build, lint, and test jobs all pass on the exact candidate commit.
- No release or deployment occurs without explicit approval.

## 6. Out of scope

- Copying competitor source code, logos, artwork, branding, text, or proprietary designs.
- Replacing Ecclesia with a fork of any competitor.
- Rewriting the application in a new framework.
- Removing existing church-specific workflows to simplify the upgrade.
- Shipping AI-generated financial decisions or sending communications without human review.
- Claiming parity with a competitor where no equivalent implementation and test evidence exists.

## 7. Research method

Use Craft Anything in Clean-room mode for public-facing competitor observations only: publicly visible screens, navigation, responsive layout, and documented user workflows. Record screenshots/observations and evidence. Do not use Deep mode to extract proprietary code or assets. Treat Craft Anything as an early-alpha research/build aid, not as proof that a generated feature works. Validate all generated changes against Ecclesia's tests and licensing constraints.

Competitor references:
- Rock RMS: https://www.rockrms.com/
- Planning Center: https://www.planningcenter.com/
- ChurchTrac: https://www.churchtrac.com/
- ChMeetings: https://www.chmeetings.com/
- Subsplash: https://www.subsplash.com/

Craft Anything: https://github.com/storytold/craft-anything
