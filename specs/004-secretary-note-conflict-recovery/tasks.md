# Tasks

- [x] T001 Trace client queue duplication and server-side version conflict behavior.
- [x] T002 Add Secretary Note queue coalescing with latest payload and earliest baseVersion.
- [x] T003 Preserve conflict state across subsequent offline edits.
- [x] T004 Stop automatic retries for known Secretary Note version conflicts.
- [x] T005 Keep server and offline copies separate in the workspace during conflict review.
- [x] T006 Add explicit keep-phone, keep-server, and combine actions.
- [x] T007 Archive the offline payload locally before accepting the server copy.
- [x] T008 Add queue coalescing and conflict-hold regression tests.
- [ ] T009 Run lint, typecheck, full tests, web/Windows build, Android build, ABI/package checks, and permanent-key signature verification.
- [ ] T010 Inspect scoped diff and record CI/device validation. No merge or deployment.
