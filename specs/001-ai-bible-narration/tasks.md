# Tasks: AI Bible Narration

**Status:** Planning only. No implementation task is marked complete.

## Phase 1 — Audit and research
- [ ] T001 Trace the existing Bible Listen UI and TypeScript/native bridge in `src/components/OfflineBibleModule.tsx`.
- [ ] T002 Trace Android narration services, audio focus, lifecycle, model storage, and permissions.
- [ ] T003 Inventory current Sherpa-ONNX integration, model assets, download implementation, checksums, and related tests.
- [ ] T004 Confirm supported Android API levels, ABI, target device RAM/storage, and current app package/signing constraints.
- [ ] T005 Review official repositories, model cards, weight licences, voice-data licences, and distribution terms for Kokoro, MeloTTS, Piper, F5-TTS, and OpenVoice.
- [ ] T006 Benchmark candidate models on target-class Android hardware using a shared English Bible passage set; record naturalness, intelligibility, startup, synthesis speed, RAM, storage, and thermal behavior.
- [ ] T007 Assess Akan/Twi coverage and pronunciation with appropriate language review; document unsupported areas.
- [ ] T008 Produce a model selection report with pass/fail reasons and identify the smallest viable set of narrator choices.

## Phase 2 — Architecture and fallback
- [ ] T009 Define narrator adapter contracts for device TTS, neural TTS, and personal voice profiles.
- [ ] T010 Add tests proving device TTS remains the default and works without any model download.
- [ ] T011 Add fallback tests for unavailable, corrupt, unsupported, or failed neural models.
- [ ] T012 Define catalogue metadata and storage lifecycle without committing model binaries.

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
