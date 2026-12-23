# Tasks: Professional Bible Reader

## Phase A — Baseline and diagnosis
- [x] T001 Inspect existing Bible UI, narration engines, native bridges, model catalogue, and app identity.
- [x] T002 Create the approved feature spec and implementation plan on a dedicated feature branch.
- [ ] T003 Trace the observed Listen crash through JS, worker, native bridge, audio focus, model loading and Android lifecycle; document evidence.
- [ ] T004 Audit the existing Kokoro and TinyVoca voice mapping end-to-end; determine why selections sound identical.
- [ ] T005 Audit font and wallpaper asset licensing and identify 20 distributable offline fonts and optimized wallpapers.

## Phase B — Narration reliability
- [ ] T006 Implement a single active playback session with safe, idempotent start/stop/cancel and cleanup.
- [ ] T007 Fix Kotlin Kokoro playback lifecycle, native audio initialization, AudioTrack error handling, memory pressure and cancellation.
- [ ] T008 Fix TinyVoca worker voice propagation and playback lifecycle; ensure F2/M2 produce distinct outputs.
- [ ] T009 Add Kokoro speaker preview and TinyVoca voice preview using the actual synthesis paths.
- [ ] T010 Add accurate readiness/health state and actionable error/fallback behavior; never equate downloaded with playback-ready.
- [ ] T011 Add unit tests for engine routing, voice mapping, playback transitions, cancellation and fallback.

## Phase C — Professional reading UI
- [ ] T012 Move narrator download/selection/voice/speed controls into a dedicated Bible Settings view.
- [ ] T013 Reorganize the reader into a compact scripture-first layout matching the supplied reference; retain all existing tools.
- [ ] T014 Keep Listen visible and wire it to the persisted narrator selection.

## Phase D — Appearance customization
- [ ] T015 Add 12 solid colour themes.
- [ ] T016 Add custom gradient colour selection, blend slider and live preview.
- [ ] T017 Add curated Christian wallpaper themes using optimized, licensed offline assets.
- [ ] T018 Add custom theme and 0–100% opacity control with readability protection.
- [ ] T019 Add 20 distinct licensed local fonts with preview and fallback glyph support.
- [ ] T020 Add font-size and scripture text-colour controls.
- [ ] T021 Persist and restore all appearance and narrator settings without changing Bible data/progress.

## Phase E — Verification and delivery
- [ ] T022 Test all 5 Kokoro speaker IDs and both TinyVoca voices with common preview text; compare generated audio and verify perceptual difference.
- [ ] T023 Test device TTS fallback and Twi device-voice behavior.
- [ ] T024 Test all theme, gradient, wallpaper, opacity, font, size, colour and persistence controls.
- [ ] T025 Regression-test translations, reading position, compare mode, search, bookmarks, notes, Study and Complete.
- [ ] T026 Run lint, tests, web/Windows build, Android debug/release builds and ABI/package/signature checks; fix and rerun failures.
- [ ] T027 Perform physical Android playback and visual tests where an actual device is available; record any remaining manual gate.
- [ ] T028 Run Spec Kit analyze/converge, inspect the complete diff and update this task record.
- [ ] T029 Prepare the final signed APK using the existing permanent key; do not merge, deploy or publish without separate approval.

## Completion rule
A task is complete only when the stated behavior is implemented and verified. CI success does not replace real-device playback checks.
