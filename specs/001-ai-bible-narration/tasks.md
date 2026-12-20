# Tasks: AI Bible Narration

**Status:** Phase 1 repository audit and model research are recorded. Phase 2 resolver/fallback foundation is implemented. Kokoro 82M is selected as the five-voice quality candidate, but no Kokoro runtime, model download, or voice playback is yet implemented. The next gate is proving an Android-WebView-compatible offline runtime without changing minSdk 24 or removing supported ABIs.

## Phase 1 — Audit and research

- [x] T001 Trace the existing Bible Listen UI and TypeScript/native bridge.
- [x] T002 Trace the Android narration bridge, device TTS bridge, media-session service, and model installer. Physical lifecycle/audio-focus validation remains pending.
- [x] T003 Inventory the current TinyVoca model, assets, download source, checksum, installer, and Sherpa-ONNX build dependency.
- [x] T004 Record Android baseline: minSdk 24, targetSdk 35, applicationId `org.ecclesiaregister.app`, ABI splits arm64-v8a/armeabi-v7a/x86_64.
- [x] T005 Review candidate code/model licences, languages, size, and Android runtime evidence.
- [x] T006a Add the Kitten Nano archive audit script and CI audit job. This was research only; Kitten is not the selected five-voice engine.
- [ ] T007 Assess Akan/Twi coverage and pronunciation with appropriate language review; document unsupported areas.
- [x] T008 Select Kokoro 82M as the five-voice quality candidate and record its five English speaker IDs. Final production acceptance remains gated on runtime, licensing, and device tests.

## Phase 2 — Architecture and fallback

- [x] T009 Define the platform-neutral narrator descriptor and selection/fallback contract.
- [x] T010 Add tests proving device TTS remains the default and works without model download.
- [x] T011 Add fallback tests for unavailable, corrupt, unsupported, or failed neural models.
- [x] T012 Define catalogue metadata and storage lifecycle without committing model binaries.

## Phase 3 — Kokoro runtime and five voices

- [ ] T013 Prove a locally bundled MediaPipe Tasks Audio Web/WASM runtime can initialize and synthesize inside the existing Android WebView without a network connection.
- [ ] T014 Verify API 24/25 and all current ABI builds remain supported; if the Web route fails, evaluate an alternate compatible runtime before changing platform requirements.
- [ ] T015 Pin the Kokoro model revision, exact file size, SHA-256, model format, source, licence, and notices.
- [ ] T016 Extend the app-private model manager for the single approximately 295 MB package, including resumable download, actual progress, pause/retry, hash verification, atomic activation, and deletion.
- [ ] T017 Implement the Kokoro adapter and connect actual voice IDs: `af_heart`, `af_bella`, `af_nicole`, `am_fenrir`, and `bf_emma`.
- [ ] T018 Implement streaming audio playback, stop/cancel, pause/resume, verse transitions, audio focus, and lifecycle handling.
- [ ] T019 Test all five voices with the same Bible passage for pronunciation, intelligibility, prosody, and distinctness.
- [ ] T020 Verify offline synthesis after installation, including airplane mode and app restart.
- [ ] T021 Benchmark startup, synthesis speed, memory, thermal behavior, and battery on physical Android hardware.

## Phase 4 — Personal voice profile

- [ ] T022 Complete privacy, licensing, and on-device feasibility review for own-voice profiles.
- [ ] T023 Design explicit own-voice confirmation and consent UI, recording/import guidance, and local data handling.
- [ ] T024 Implement own-voice profile creation only if on-device feasibility and licensing gates pass.
- [ ] T025 Add profile preview, selection, and robust deletion of profile and source audio.
- [ ] T026 Test denial/cancellation, interrupted creation, storage errors, deletion, and absence of audio in logs/analytics.

## Phase 5 — Regression and convergence

- [ ] T027 Regression-test Bible reading, search, bookmarks, highlights, notes, and translation selection.
- [ ] T028 Test offline mode, partial/corrupt downloads, low storage, network loss, and process restart.
- [ ] T029 Run repository tests, TypeScript checks, Android builds, and focused narrator tests; fix and rerun failures.
- [ ] T030 Perform physical-device tests and record automated versus manual checks.
- [ ] T031 Run Spec Kit analyze/converge; resolve remaining requirement and implementation gaps.
- [ ] T032 Prepare a completion report and request separate approval before any merge, deployment, or release publication.

## Dependency notes

- T001–T008 establish the repository baseline and candidate decision.
- T009–T012 establish the fallback foundation before model-specific UI.
- T013–T021 must pass before declaring the five Kokoro voices available.
- T022–T026 remain separate and consent-gated.
- T027–T031 are required before declaring the feature complete.
- No merge to `main`, production deployment, public release, or signed release APK distribution without explicit user approval.
