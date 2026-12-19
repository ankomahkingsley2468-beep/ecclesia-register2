# Tasks: AI Bible Narration

**Status:** Phase 1 desk research and the Kitten Nano archive audit are recorded; physical-device benchmarking and Akan/Twi language validation remain open. Phase 2 resolver, fallback tests, catalogue metadata, and Bible-reader narrator selection are implemented on the feature branch. Both push and pull-request CI runs for commit `b97dc8e49e73e143f380c0d5c967f543313b11fd` completed successfully, including web/backend checks, Android debug APK compilation with Sherpa-ONNX, focused test suite, and Kitten Nano archive audit. Physical Android playback validation remains outstanding.

## Phase 1 — Audit and research
- [x] T001 Trace the existing Bible Listen UI and TypeScript/native bridge in `src/components/OfflineBibleModule.tsx`.
- [x] T002 Trace the Android narration bridge, device TTS bridge, media-session service, and model installer. Physical lifecycle/audio-focus validation remains pending.
- [x] T003 Inventory the current TinyVoca model, model assets, download source, checksum, installer, and existing Sherpa-ONNX build dependency. Confirmed Sherpa AAR is linked but its inference API is not demonstrated in the inspected narration bridge.
- [x] T004 Record repository Android baseline: minSdk 24, targetSdk 35, app ID `org.ecclesiaregister.app`, and ABI splits arm64-v8a/armeabi-v7a/x86_64. Target-device RAM/storage/performance measurements remain pending.
- [x] T005 Review official project/model licence, language, size, and Android runtime evidence for Kitten Nano 0.8 INT8, Kokoro v0.19, Supertonic 3, Piper VITS, MeloTTS, OpenVoice (cloning), and F5-TTS (excluded under current pretrained-weight terms).
- [x] T006a Run the CI archive audit and record the Kitten Nano 0.8 INT8 archive SHA-256 and required-file inventory. CI passed in runs 50542425503 and 50542428647; the archive audit artifact is retained in GitHub Actions.
- [ ] T007 Assess Akan/Twi coverage and pronunciation with appropriate language review; document unsupported areas.
- [ ] T008 Produce final model selection report with pass/fail reasons after physical-device and exact-asset licence checks.

## Phase 2 — Architecture and fallback

A platform-neutral routing contract and focused tests are implemented under `src/services/bibleNarrationCoordinator.ts` and `src/services/bibleNarrationCoordinator.test.ts`. The live Bible reader now exposes a persisted device/AI narrator choice and routes English playback through the resolver; unavailable AI narration falls back to device speech. The device voice remains the default.
- [x] T009 Define a platform-neutral narrator descriptor and selection/fallback contract for device TTS, TinyVoca, Sherpa-ONNX, and future personal profiles.
- [x] T010 Add tests proving device TTS remains the default and works without any model download.
- [x] T011 Add fallback tests for unavailable, corrupt, unsupported, or failed neural models.
- [x] T012 Define catalogue metadata and storage lifecycle without committing model binaries.

## Phase 3 — Downloadable narrator voices
- [ ] T013 Implement catalogue UI using only validated model/voice entries.
- [ ] T014 Implement truthful preview behavior and model/voice selection.
- [ ] T015 Implement download progress, cancellation, retry, integrity verification, activation, and deletion.
- [ ] T016 Implement offline synthesis through the selected Android-compatible runtime.
- [ ] T017 Test playback pause/resume/stop, verse transitions, audio focus, and app lifecycle.
- [ ] T018 Verify selected voices work in airplane mode after installation.

## Phase 4 — Personal voice profile
- [ ] T019 Complete a privacy and on-device feasibility review for own-voice profile generation.
- [ ] T020 Design explicit own-voice confirmation and consent UI, recording/import guidance, and local data handling.
- [ ] T021 Implement own-voice profile creation only if on-device feasibility and licensing gates pass.
- [ ] T022 Add profile preview, selection, and robust deletion of profile and source audio.
- [ ] T023 Test denial/cancellation, interrupted creation, storage errors, deletion, and absence of audio in logs/analytics.

## Phase 5 — Regression and convergence
- [ ] T024 Regression-test Bible reading, search, bookmarks, highlights, notes, and translation selection.
- [ ] T025 Test offline mode, partial/corrupt downloads, low storage, network loss, and process restart.
- [ ] T026 Run existing tests, TypeScript checks, Android build, and new focused tests; fix and rerun failures.
- [ ] T027 Perform physical-device tests and record which checks are automated versus manual.
- [ ] T028 Run Spec Kit analyze/converge; resolve all remaining requirement and implementation gaps.
- [ ] T029 Prepare a completion report and request separate approval before any merge, deployment, or release publication.

## Dependency notes
- T001–T008 must precede model-specific implementation.
- T009–T012 must pass before UI is wired to a new runtime.
- T019 must pass before implementing personal voice profile generation.
- T024–T028 are required before declaring the feature complete.
