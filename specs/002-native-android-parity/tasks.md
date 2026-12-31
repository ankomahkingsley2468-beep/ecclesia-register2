# Tasks: Native Android Feature Parity

## Stage A — Foundation

- [x] A001 Add a separate unsigned Android debug validation workflow.
- [ ] A002 Verify Android debug compilation and unit-test workflow on GitHub Actions.
- [ ] A003 Inspect and document current native screen/state responsibilities.
- [ ] A004 Extract session and navigation state without changing behavior.
- [ ] A005 Add role/permission model and tests aligned with backend RBAC.
- [ ] A006 Add reusable loading, empty, error, offline, and sync status UI.

## Stage B — Members and attendance

- [ ] B001 Map member API request/response contracts from backend and web services.
- [ ] B002 Add member repository and tests.
- [ ] B003 Add member search, detail, registration, and edit screens.
- [ ] B004 Add QR membership identity display and scanning flow.
- [ ] B005 Map attendance API and authorization contracts.
- [ ] B006 Add attendance session selection, check-in, duplicate protection, and correction flow.
- [ ] B007 Add supported offline attendance queueing and conflict tests.

## Stage C — Finance and departments

- [ ] C001 Map finance API contracts and role permissions.
- [ ] C002 Add income/offering screens and repository.
- [ ] C003 Add expense/category/receipt screens and repository.
- [ ] C004 Add finance history and report consistency tests.
- [ ] C005 Map department and leadership API contracts.
- [ ] C006 Add department workspaces and role-aware navigation.

## Stage D — Secretary and Bible

- [ ] D001 Add local-first secretary notes storage and migration tests if required.
- [ ] D002 Add meeting minutes and export behavior.
- [ ] D003 Implement live dictation partial results and microphone lifecycle tests.
- [ ] D004 Map existing Bible content/licensing and reader data contracts.
- [ ] D005 Add native Bible reader, reading progress, and theme preferences.
- [ ] D006 Add speech playback with explicit unavailable/error states and lifecycle tests.

## Stage E — Ministry, reports, backup, settings

- [ ] E001 Map Ministry Hub API contracts and permissions.
- [ ] E002 Add ministry workflows.
- [ ] E003 Add central reports and verified totals.
- [ ] E004 Implement genuine PDF generation and print/share flows.
- [ ] E005 Implement backup validation, restore confirmation, and recovery tests.
- [ ] E006 Add account/church/sync settings.

## Stage F — Hardening

- [ ] F001 Run full Android unit and migration test suites.
- [ ] F002 Run role and church-isolation tests.
- [ ] F003 Run offline/reconnect and conflict tests.
- [ ] F004 Run web/backend and Windows regression workflows.
- [ ] F005 Verify app install and upgrade on physical Android devices.
- [ ] F006 Verify permanent-key release signing without changing the existing key.
- [ ] F007 Prepare release artifacts only after explicit user approval.

## Guardrails

- Never merge to `main`, deploy, or publish a release APK without explicit approval.
- Never change the Android application ID or permanent release keystore.
- Never delete or destructively migrate existing church data.
- Never add Ghana Card or NHIS fields.
- Never ship placeholder controls or pretend an unavailable service succeeded.
