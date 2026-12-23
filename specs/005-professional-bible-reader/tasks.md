# Tasks: Professional Bible Reader

## Phase A — Baseline and diagnosis
- [x] T001 Inspect existing Bible UI, narration engines, native bridges, model catalogue, and app identity.
- [x] T002 Create the approved feature spec and implementation plan on a dedicated feature branch.
- [x] T003 Trace the observed Listen crash through JS, worker, native bridge, audio focus, model loading and Android lifecycle; document evidence.
- [x] T004 Audit the existing Kokoro and TinyVoca voice mapping end-to-end; determine why selections sound identical.
- [x] T005 Audit font and wallpaper asset licensing and identify 20 distributable offline fonts and optimized wallpapers.

## Phase B — Narration reliability
- [x] T006 Implement a single active playback session with safe, idempotent start/stop/cancel and cleanup.
- [x] T007 Fix Kotlin Kokoro playback lifecycle, native audio initialization, AudioTrack error handling, memory pressure and cancellation.
- [x] T008 Fix TinyVoca worker voice propagation and playback lifecycle; ensure F2/M2 produce distinct outputs.
- [x] T009 Add Kokoro speaker preview and TinyVoca voice preview using the actual synthesis paths.
- [x] T010 Add accurate readiness/health state and actionable error/fallback behavior; never equate downloaded with playback-ready.
- [x] T011 Add focused tests for playback transitions, cancellation and fallback; theme/contrast and voice synthesis audits are already covered.
- [ ] T011a Fix USFM Strong's/morphology metadata leakage and add parser regression fixtures plus whole-corpus text validation.
- [x] T011b Replace the full-screen native font selector with a compact bounded menu that previews each font in its own typeface.
- [ ] T011c Profile and reduce neural narrator time-to-first-audio; warm/preflight the selected model and reuse runtime safely.
- [x] T011d Verify Pause/Resume/Stop controls and add the Study Retake action while retaining the previous score.

## Phase C — Professional reading UI
- [x] T012 Move narrator download/selection/voice/speed controls into a dedicated Bible Settings view.
- [x] T013 Reorganize the reader into a compact scripture-first layout matching the supplied reference; retain all existing tools.
- [x] T014 Keep Listen visible and wire it to the persisted narrator selection.

## Phase D — Appearance customization
- [x] T015 Add 12 solid colour themes.
- [x] T016 Add custom gradient colour selection, blend slider and live preview.
- [x] T017 Add the initial curated Christian wallpaper theme catalogue.
- [x] T017a Replace gradient placeholders in the Christian photo-wallpaper menu with 20 distinct Google Images discovery choices inspired by the user's reference images; user-selected photos are saved locally for offline use.
- [ ] T017b Add a Find more Christian wallpapers action that opens Google Images without scraping or bundling unlicensed results.
- [ ] T017c Add secure Android gallery/photo-picker and browser fallback selection; persist a managed app-private copy and support preview/apply/replace/clear.
- [ ] T017d Keep photo wallpapers separate from gradient themes; add image overlay/contrast protection and invalid/missing-image recovery.
- [x] T018 Add custom theme and 0–100% opacity control with readability protection.
- [x] T019 Add 20 distinct licensed local fonts with preview and fallback glyph support.
- [x] T020 Add font-size and scripture text-colour controls.
- [x] T021 Persist and restore all appearance and narrator settings without changing Bible data/progress.

## Phase E — Verification and delivery
- [ ] T022 TinyVoca F2/M2 synthesis audit passed in CI; still physically listen to all five Kokoro speaker IDs and confirm perceptual difference.
- [ ] T023 Physical-device test device TTS fallback and Twi device-voice behavior.
- [ ] T024 Complete visual/device verification of theme, gradient, wallpaper, opacity, font, size, colour and persistence controls; pure helper tests pass.
- [x] T025 Regression-test translations, reading position, compare mode, search, bookmarks, notes, Study and Complete.
- [x] T026 Run lint, tests, web/Windows build, Android debug/release builds and ABI/package/signature checks; fix and rerun failures.
- [ ] T027 Perform physical Android playback and visual tests where an actual device is available; record any remaining manual gate.
- [x] T028 Run Spec Kit analyze/converge, inspect the complete scoped diff and update this task record.
- [x] T029 Prepare the final signed APK using the existing permanent key; do not merge, deploy or publish without separate approval.

## Completion rule
A task is complete only when the stated behavior is implemented and verified. CI success does not replace real-device playback checks.

## Scripture text integrity evidence
- Corrected USFM cleaner to preserve the visible lemma from `\\w` and `\\+w` fields while stripping Strong's and morphology attributes and word markers.
- Added build-time self-test fixtures for both standard and plus-prefixed word markers. Whole-corpus validation remains part of the Bible generation gate; source content and verse-level correctness still require CI verification.

## Expanded wallpaper implementation evidence
- Added 20 distinct Christian wallpaper discovery queries in `src/services/bibleWallpaperStorage.ts`, including the user's reference styles (dark stone cross, dramatic sky cross, sunlit hill cross, mountain cross and Jesus-centred artwork).
- Added external Google Images links, explicit user download/selection flow, and app-private IndexedDB persistence for gallery-selected JPG/PNG/WebP images up to 12 MB.
- Automated tests verify all 20 discovery IDs and search terms are unique and Google Images URLs are safely encoded.
- The 20 discovery choices are Google search shortcuts, not 20 bundled licensed photo assets. The bundled photographic asset requirement remains open until licensed files are added; do not claim those 20 images are bundled or available offline.

## Final build evidence
- Feature branch: `feat/bible-reader-professional-narration-themes-20261223` (not merged to main).
- Final source commit: `beaabded4df1239a70fc9a1ba3d7460167ec1c44`.
- Final signed release workflow: `51222013845` — success.
- Final CI workflow: `51222013856` — web/typecheck/build and TinyVoca voice audit succeeded; Android debug job was also successful on the immediately preceding source commit `c3bc9e9c9d057591c12fbc6165ccd0b5c6693a0b` before deletion of unused duplicate public font copies.
- Release package: `org.ecclesiaregister.app`, version `1.0.6`, version code `7`.
- Three signed ABI APKs verified by apksigner; permanent certificate SHA-256: `7e29e21b9fda9f4fac7def105e0c62355132675b44a5fc235e110f761d0c2314`.
- Artifact: `17617101034` (Ecclesia-Register-Android-Release-Signed.zip).
- Remaining manual gate: physical Android testing of all Kokoro voices, playback lifecycle, Twi/device voice, and visual theme/font appearance. No physical device test is claimed.
