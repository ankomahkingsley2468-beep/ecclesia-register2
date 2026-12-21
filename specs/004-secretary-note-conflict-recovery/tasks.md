# Tasks

- [x] T001 Trace client queue duplication and server-side version conflict behavior.
- [x] T002 Add Secretary Note queue coalescing with latest payload and earliest baseVersion.
- [x] T003 Preserve conflict state across subsequent offline edits.
- [x] T004 Stop automatic retries for known Secretary Note version conflicts.
- [x] T005 Keep server and offline copies separate in the workspace during conflict review.
- [x] T006 Add explicit keep-phone, keep-server, and combine actions.
- [x] T007 Archive the offline payload locally before accepting the server copy.
- [x] T008 Add queue coalescing and conflict-hold regression tests.
- [x] T009 Run lint/typecheck, web and Windows asset build, all 58 tests, Android debug/release builds, three ABI APK checks, package identity check, and permanent-key signature verification.
- [x] T010 Inspect scoped diff and confirm no main merge, production deployment, or public release.
- [ ] T011 Validate the offline conflict recovery flow on a physical Android device with a real conflicted note queue.

## CI and Release Verification
- CI run: 50864295029 — success; lint/typecheck, web/Windows build, 58 tests (0 failures), Android debug build.
- Android release run: 50864295376 — success; permanent release credentials validated; three signed ABI APKs uploaded.
- Package: org.ecclesiaregister.app; version 1.0.5; version code 6.
- Permanent signer SHA-256: 7e29e21b9fda9f4fac7def105e0c62355132675b44a5fc235e110f761d0c2314.
- Physical-device conflict recovery test remains pending; no main merge or deployment performed.
