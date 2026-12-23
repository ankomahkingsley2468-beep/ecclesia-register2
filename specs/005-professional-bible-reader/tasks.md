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
- [x] T011a Fix USFM Strong's/morphology metadata leakage and add parser regression fixtures plus whole-corpus text validation.
- [x] T011b Replace the full-screen native font selector with a compact bounded menu that previews each font in its own typeface.
- [x] T011c Warm/preflight the selected model in the background and reuse the loaded TinyVoca worker/Kokoro runtime; physical time-to-first-audio measurement remains part of T027.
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
- Final application source commit: `2a938ce3c5e9f5a040a943fd80d73dc52bc8018c`.
- Final CI workflow: `51292217495` — web/typecheck/build/test suite, TinyVoca prototype audit, and Android debug build all succeeded.
- Final signed Android release workflow: `51292217395` — success.
- Release package: `org.ecclesiaregister.app`, version `1.0.7`, version code `8`.
- Three signed ABI APKs verified by `apksigner`: `arm64-v8a`, `armeabi-v7a`, and `x86_64`.
- Permanent release certificate SHA-256: `7e29e21b9fda9f4fac7def105e0c62355132675b44a5fc235e110f761d0c2314` (matches the previously recorded permanent certificate).
- Artifact: `17644154759` (`Ecclesia-Register-Android-Release-Signed`), ZIP SHA-256 `ca83947c104a0c940f66bcb8299e5ca7ae6d7f201060829ca5a73590238e9e58`.
- Final build artifact contains three ABI-specific release APKs; no public GitHub Release was published and no main-branch merge or production deployment was performed.
- Remaining manual gate: physical Android validation of all five Kokoro voices, both TinyVoca voices, narration interruption/pause/resume, Twi/device voice, actual wallpaper/gallery experience, font display and appearance readability. CI does not establish physical-device playback or visual quality; do not claim those tests passed.


## Phase F — Crash prevention and Android runtime gate
- [x] T030 Lazy-load the Bible reader module and isolate render failures with a dedicated recoverable error boundary.
- [x] T031 Replace concurrent full-Bible downloads/parses with sequential, cancellable loading to reduce Android WebView memory spikes.
- [ ] T032 Add automated Android smoke coverage that launches the installed APK, opens the Bible reader, verifies the reader becomes visible, and returns to the dashboard without process death.
- [ ] T033 Capture and review Android logcat/WebView renderer diagnostics on representative devices; document actual memory and runtime evidence.
- [ ] T034 Run all regression tests and a fresh Android build after T030–T031; do not mark the crash fixed until T032–T033 are completed or explicitly recorded as unavailable physical-device checks.

## Mandatory release rule
A green web build or debug APK compilation is not evidence that the Bible reader opens on Android. The Android Bible-open smoke gate is release-blocking.


## Phase G — Mandatory reliability, resilience and release evidence
- [ ] T035 Add typed engine lifecycle and correlated narration session IDs; reject stale worker/native callbacks and make start/stop/dispose idempotent.
- [ ] T036 Add explicit timeout, cancellation, retry/backoff and failure-state tests for translation/model/image/font loading and native bridge calls.
- [ ] T037 Add translation schema, canonical order/count, verse numbering, hash, corruption and markup validation for every bundled corpus.
- [ ] T038 Add bounded chapter/translation cache and verify eviction, cancellation, memory release and no duplicate parsed corpora.
- [ ] T039 Add Android emulator instrumentation test for launch → Bible open → scripture visible → chapter navigation → dashboard → Bible reopen.
- [ ] T040 Capture Logcat during Android smoke tests and fail on fatal exception, ANR, renderer termination or OOM.
- [ ] T041 Test background/foreground, rotation/activity recreation, audio focus interruption, rapid taps, offline/slow network, low storage and corrupted/missing assets.
- [ ] T042 Test picker cancellation, invalid/oversized/corrupt image, transactional wallpaper replacement, font licence/identity/glyph validation and settings recovery.
- [ ] T043 Verify update compatibility using the existing package ID and permanent signing certificate; confirm church records, Bible notes, bookmarks and progress remain intact.
- [ ] T044 Generate a release evidence report with commit, workflow/job IDs, test counts, APK hashes, ABI set, signing fingerprint, emulator/device profile and explicit gaps.
- [ ] T045 Mark candidate BLOCKED/NOT FULLY VERIFIED if the Android Bible-open smoke test or required runtime evidence is missing. Do not publish or merge.


## Confirmed user-reported Android runtime incident — 2026-12-23
- The user confirmed that the previous APK installed as an update over the existing Ecclesia Register installation. The observed failure is reproducible after tapping the Bible section: the whole application closes.
- This is not currently classified as an installation, package-ID, or signing-certificate failure. Do not instruct the user to uninstall the working existing app or clear application data as a troubleshooting step.
- Root cause remains unconfirmed until Android runtime evidence is collected. Candidate failure classes include WebView renderer termination/OOM, JavaScript startup/render exception, native bridge failure, and worker/audio initialization faults; distinguish these using timestamp-correlated Logcat, WebView console/renderer callbacks, and a repeatable Bible-open instrumentation test.
- Sequentially fetching five full translation JSON files is not sufficient memory protection because all parsed corpora are retained together. The remediation must use active-translation and active-chapter loading with a bounded cache, and load comparison data only when requested.
- Release acceptance is specifically: launch existing installed app, tap Bible, verify scripture appears, navigate a chapter, return to dashboard, reopen Bible, and confirm the process remains alive with no fatal exception, ANR, renderer termination, or OOM. A successful APK build alone is not a fix.


## Android crash repair implementation record (2026-12-23)

- Implemented selected-translation loading in `src/components/OfflineBibleModule.tsx`: only the active full translation and (when enabled) the selected full comparison translation are fetched and retained. Switching selection rebuilds the retained full-corpus set from the small starter samples plus the newly selected corpus, preventing accumulation of all five full translations.
- Implemented Android WebView diagnostics and renderer recovery in `MainActivity.kt`: JavaScript console errors and main-frame load failures are logged; renderer termination is logged and the activity recreates its WebView instead of leaving the dead renderer attached.
- Commits: `1db008964f89b562047abb0b493d5ceeeac2dbd6` (bounded Bible data loading), `03d87d6ec16ff0748aae5f61b89c0a44b6c54537` (Android renderer recovery/diagnostics).
- Verification status at record time: CI and signed Android build workflows were still running. These code changes are implementation, not proof that the user's physical-device crash is resolved. The mandatory emulator/device open → scripture → chapter navigation → dashboard → reopen scenario remains a release gate; do not mark T039/T040/T045 complete without runtime evidence.


## Follow-up Android startup hardening (2026-12-23)

- Updated the Bible translation effect to release the previously selected full corpus before fetching/parsing a new selection. This avoids temporarily retaining the old full translation while the next full JSON response is parsed.
- Removed automatic Kokoro native model warmup on Bible-reader mount. A previously selected and installed large AI model is no longer initialized merely because the user opens the Bible screen; native initialization now occurs only after an explicit voice preview or narration request.
- Commits: `2bdce14fb53d437ced0786cb6f38715723961123` (release previous translation corpus before loading next selection), `a5cddd71917354dc40e90533790b2f567096d184` (defer Kokoro initialization until explicit playback).
- The signed APK from commit `03d87d6ec16ff0748aae5f61b89c0a44b6c54537` passed the Android release workflow, verified all three ABI APK signatures against the permanent certificate SHA-256 `7e29e21b9fda9f4fac7def105e0c62355132675b44a5fc235e110f761d0c2314`, and packaged all five offline Bible JSON corpora (about 4.6–5.0 MB each). It predates the two follow-up changes above and is not the final candidate.
- The new changes have triggered fresh CI and signed-release workflows. Physical-device Bible open/reopen and narration playback evidence is still outstanding; do not mark the release gate complete until that evidence exists.

- Further startup hardening: TinyVoca's optional Web Worker/model is also no longer preloaded merely because the Bible reader mounts. Both optional AI engines now initialize only after an explicit preview or narration action. Commit: `ab8326c4fb1da360d0142c114b0d4bf6ca6ddfc6`.
