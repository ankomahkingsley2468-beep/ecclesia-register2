# Feature Specification: Professional Bible Reader, Reliable Narration, and Appearance Customization

**Feature branch:** `feat/bible-reader-professional-narration-themes-20261223`
**Status:** Approved for implementation by the user on 2026-12-23.

## 1. Goal
Upgrade the existing Ecclesia Register Bible reader in place. Fix the observed Listen-triggered app exit and incorrect/similar narrator voice output, simplify the reading interface, and add persistent appearance customization. Preserve existing translations, offline Bible data, bookmarks, notes, study/complete progress, reading position, and all unrelated application features.

## 2. P1 — Reliable narrator playback
- Trace the full Android WebView → JavaScript interface → Kotlin TTS → native audio playback lifecycle for device TTS, TinyVoca neural, and Kokoro.
- Reproduce and correct the failure path; guard model loading, JNI/native runtime initialization, AudioTrack creation/writes, WebAudio context lifecycle, audio focus, cancellation, chapter transitions, background/foreground changes, and teardown.
- Never let an exception or rejected Promise escape a UI event handler and terminate the app. Surface a useful error and fall back to device TTS where possible.
- Ensure Play/Listen starts the currently selected narrator, Pause/Resume/Stop work, and repeated play or chapter changes do not leave overlapping workers, engines, or tracks.
- Do not show "installed/ready" as proof of working playback. Verify the required model files, engine initialization, and a successful synthesis/playback handshake.
- Keep built-in Android device TTS available as a no-download fallback and for Akan/Twi until a validated Twi AI model exists.

## 3. P1 — Five distinct Kokoro voices
- Keep the existing downloaded Kokoro model and its five real speaker IDs: af_heart, af_bella, af_nicole, am_fenrir, bf_emma.
- Correct mapping between UI voice IDs and native speaker IDs.
- Selecting a voice must pass that exact speaker ID to synthesis. A changed label alone is not acceptable.
- Provide a preview action using the same actual synthesis path as chapter playback.
- Make voice selection persistent.
- Show each voice's actual supported presentation; do not mislabel voices.
- Run all five through identical sample text and verify output samples differ. If a voice cannot be synthesized, mark it unavailable and explain why rather than silently using another voice.

## 4. P1 — Existing neural narrator
- Preserve the existing TinyVoca model, model manager, worker and its currently available F2/M2 voice options.
- Correct voice selection so F2 and M2 actually result in distinct synthesis output.
- Provide a preview action and persist the selected neural voice.
- Keep the existing model download/removal and offline behavior.
- Do not replace the existing model or display unsupported extra voices.

## 5. P1 — Narrator selection and settings
- Offer three clear narrator engines: Five AI Voices (Kokoro), Neural Narrator (existing TinyVoca), and Device Voice.
- Keep the user's engine and voice choice between sessions.
- Keep narrator engine/voice, speed, and preview controls inside a dedicated Bible Settings area, not large panels on the reading screen.
- The Listen control on the reader uses the saved choice. Show concise playback state and current verse.

## 6. P1 — Clean Bible reader layout
- Use the user's third supplied screenshot as the primary arrangement reference.
- Scripture is the main visual focus.
- Compact header: book/chapter and translation; compact chapter selector; small verse numbers; verse text.
- Provide compact tool buttons for Study, Complete, Listen, bookmarks/highlights, notes, search, and navigation.
- Move advanced controls, narrator downloads and configuration into Bible Settings or compact drawers/dialogs.
- Reduce large stacked cards, excessive padding, duplicate labels, and sidebar clutter. Maintain mobile responsiveness, readable touch targets, accessibility labels and current features.
- Listen should be directly visible on the reading screen and start selected narration with one tap.

## 7. P1 — Bible appearance settings
Persist all settings locally and scope them to the current device/user context without modifying Bible content or church records.

### Solid themes
Provide 12 named solid colour choices, including green and blue, with swatches and readable defaults.

### Gradient themes
Allow the user to select start/end colours, adjust blend direction/position with sliders, preview changes live, and apply/reset.

### Christian wallpaper themes
Provide at least 20 curated Christian wallpaper discovery choices inspired by the user's references (cross among dark rocks, cross under dramatic clouds, cross on a sunlit hill, cross on a mountain, Jesus-centred artwork, sunrise/sunset, Bible, prayer and peaceful nature). Each choice opens a targeted Google Images search; the user chooses and downloads a picture. Do not scrape Google or bundle unlicensed search results. Provide a secure gallery picker so the selected image is saved locally and remains available offline. Keep gradients separate from photographic wallpapers.

### Custom theme
Allow a custom solid colour or gradient, user-selected wallpaper where supported, and background opacity.


### Christian photographic wallpapers — expanded approved scope
- Replace the current gradient-only Christian wallpaper placeholders with **at least 20 distinct Christian wallpaper discovery choices** that open targeted Google Images searches. The menu must reflect the user's supplied visual references: dark stone cross, cross under dramatic clouds, cross on a sunlit hill framed by trees, cross on a mountain beneath moody clouds, and Jesus-centred artwork, plus varied Bible, prayer, sunrise/sunset and nature themes.
- Do not present CSS gradients or geometric cross approximations as photographic wallpapers. Keep the separate Gradient option for blended colour backgrounds.
- Google Images results are chosen and downloaded by the user. Do not scrape Google or bundle third-party results without a verified redistribution licence.
- Provide a clearly labelled **Find more Christian wallpapers** discovery area with the 20 targeted searches and secure gallery selection. A user-selected image is copied into app-private local storage and remains available offline.
- Add **Choose from my gallery** using Android's system photo picker (or a secure browser file picker fallback on non-Android targets). Let the user preview, apply, replace and clear their selected image. Request access only to the selected image; do not request broad photo-library permission when the platform picker can avoid it.
- The chosen wallpaper must appear as the Bible reader background and be persisted locally across restarts. Keep it separate from bundled wallpapers and gradients. Handle cancellation, unsupported file types, oversized images, decode failures, rotation/cropping and missing files gracefully; store a managed app-private copy so the selection survives temporary picker URI access.
- Maintain scripture readability using a configurable overlay/opacity and automatic contrast safeguards. Controls must remain usable over light and dark images. Keep wallpaper selection, gradient editor and solid-colour themes as distinct options.
- Add tests for bundled asset catalogue uniqueness/licence metadata, image selection validation, persistence/restore, picker cancellation, broken-image fallback, and contrast/overlay behavior. Verify that at least 20 distinct actual wallpaper images are available and that the reference-inspired styles are represented.

### Opacity
Provide a 0–100% slider with live preview. Use a legible overlay/backdrop strategy and preserve contrast. Opacity must not make scripture unreadable.

## 8. P1 — Typography
- Provide 20 genuinely distinct, legally distributable, offline-available reading fonts.
- Provide font preview, persistent font selection, font-size slider, and scripture text-colour picker with accessible contrast choices.
- Bundle only fonts with compatible licences and retain required notices. Do not count the same font under different labels or substitute generic CSS aliases for 20 distinct fonts.
- Keep fallback fonts for missing glyphs and Twi characters.

## 9. Persistence and compatibility
Persist narrator engine, narrator voice, speech rate, theme, gradient settings, wallpaper, opacity, font family, font size and scripture text colour. Restore them on restart. Preserve Bible progress and all existing app data. Do not introduce destructive schema migrations or alter app IDs/signing identity.

## 10. Validation
- Unit/integration tests for selection persistence, voice-ID mapping, unavailable-model handling, fallback, playback state transitions, cleanup, and theme/typography validation.
- Android build and ABI checks for arm64-v8a, armeabi-v7a and x86_64.
- Test on physical Android hardware where possible: all five Kokoro voices, both TinyVoca voices, device TTS, previews, chapter playback, stop/pause/resume, interruption, background/foreground, offline playback, restart, and repeated play.
- Verify actual audio differs for each advertised voice using generated audio hashes plus listening/quality review. Hashes alone are not sufficient proof of naturalness.
- Test all 12 colours, gradients, wallpapers, opacity extremes, all 20 fonts, font size and text colour; verify persistence and readability.
- Regression-test Bible translations, KJV/Twi data, search, bookmarks, notes, study and completion.
- Report automated and physical-device results separately. Do not claim physical testing unless actually performed.

## 11. Constraints
- Existing app only; no rebuild from scratch.
- Follow Spec Kit specify → plan → tasks → implement → verify/converge.
- Keep changes limited to Bible reader, narrator and directly required tests/assets/docs.
- Preserve Android package `org.ecclesiaregister.app`, Windows identity, permanent release signing key and existing CI secrets. Never generate or substitute signing credentials.
- Work only on this feature branch. No merge to main, production deployment, or public release without separate approval.
- Do not package unlicensed models/fonts/wallpapers, commit model binaries, or add a new large dependency without a documented need.
- Do not claim success based on UI labels or compile-only checks.


## 12. Scripture text integrity and reader controls
- Correct the USFM conversion so visible scripture words are preserved while all structural, word-level, Strong's-number and morphology metadata is removed. The reader must never display fragments such as `strong="G1437"`, `w*`, raw USFM tags, HTML attributes or parser artefacts.
- Keep each translation's exact source wording; do not paraphrase, modernize or silently rewrite scripture. Validate the pinned source integrity, 66 canonical books, 1,189 chapters, chapter/verse numbering, non-empty verses, and absence of leaked markup across every generated verse in every bundled translation.
- Add regression fixtures for standard `\\w` and `\\+w` USFM forms, including Strong's and morphology attributes. Fail the Bible-data build if any markup/metadata reaches rendered verse text.
- Keep the Bible reader scripture-first. Replace the Android full-screen native font selector with a compact anchored menu that scrolls within a bounded height and renders every font option in its actual typeface; preserve keyboard/accessibility support and selected-font preview.
- Improve neural narrator time-to-first-audio: warm the selected engine/model in the background when settings or reader opens, avoid blocking chapter UI, prepare the first verse before showing playback as started, reuse initialized model/runtime between verses, and report real loading/playback state. Keep model download separate from first-play startup.
- Retain separate Pause, Resume and Stop controls during playback. Stop must cancel current synthesis/audio and reset state; Pause must suspend and Resume continue without restarting the chapter or overlapping audio.
- After a Study result, show the score and a Retake control. Retaking creates a fresh attempt while retaining the latest score display and existing local progress; no answer state should leak into the new attempt.


## 13. Crash containment and Android memory safety (mandatory release gate)
- Load the Bible reader as a separate lazy-loaded feature chunk so its code and optional engines do not initialize during unrelated app startup.
- Wrap the Bible reader in a feature-scoped React error boundary. A reader render failure must show a recoverable error state and must not blank or terminate the main Ecclesia Register interface.
- Never download and parse all large offline translations concurrently in Android WebView. Serialize full-translation fetch/parse operations, cancel pending fetches when the reader unmounts, and measure peak memory on representative lower-memory Android devices.
- Keep Bible reader failures isolated from church data, authentication, navigation, and other modules. Do not clear local storage or database data as a crash-recovery strategy.
- Android release validation must include app launch, navigation into the Bible reader, first scripture render, book/chapter navigation, and return to the dashboard. Record Android logcat/WebView renderer failures and memory-pressure events.
- A successful TypeScript check, web test suite, or APK compilation alone does not satisfy the Bible-open release gate. If physical-device testing is unavailable, state that limitation and do not claim the release is fully verified.
- Treat any repeatable Bible-open crash, WebView renderer termination, uncaught native exception, or ANR as a release blocker.


## 14. Engineering quality parameters and failure-prevention contract (mandatory)

This section applies to the Bible reader, all narration engines, Android integration, offline assets, appearance settings, and future changes to this feature. These are acceptance criteria, not optional recommendations.

### 14.1 Architecture and isolation
- Keep Bible code behind a lazy-loaded feature boundary. Do not import or initialize optional narration runtimes, large Bible datasets, or image decoders on the dashboard/startup path.
- Keep separate adapters for device TTS, TinyVoca, Kokoro and any future engine. Each adapter must expose explicit lifecycle states: unavailable, not-downloaded, downloaded, initializing, ready, playing, paused, stopping, failed.
- Use one active narration session at a time. Give every session a unique ID; ignore stale callbacks/events from older sessions. Start, stop, dispose and retry must be idempotent.
- No unhandled Promise rejection, uncaught exception, native crash, ANR, or renderer termination may escape a Bible feature operation. Catch at the operation boundary and report a typed, user-readable error.
- A Bible-specific error boundary must protect the rest of Ecclesia Register. It must offer retry and a safe route back; it must not erase, reset or migrate user data.
- Never use a React error boundary as the only protection for asynchronous work, event handlers, workers, native calls or out-of-memory kills. Those paths require explicit try/catch, error events, cancellation and resource cleanup.
- Do not put heavy synchronous parsing, model initialization, image decoding or audio generation on the UI thread.

### 14.2 Offline data and memory
- Validate every bundled translation before exposing it: stable translation ID, expected canonical book order, 66 books, 1,189 chapters, non-empty valid chapter/verse structures, unique book identifiers, valid positive verse numbers, and no raw USFM/HTML/Strong's/morphology artefacts in rendered text.
- Validate the exact bundled asset manifest and SHA-256 hashes at build time. A missing, truncated, wrong-version or corrupt asset must produce a recoverable data error; never crash or silently claim a complete Bible is available.
- Load only the active translation and chapter needed for the current screen. Load comparison translations on demand. Do not parse all full translations concurrently or keep duplicate parsed copies unnecessarily.
- Use bounded caches with explicit eviction. Release temporary buffers, object URLs, decoded bitmaps, audio buffers, workers and native handles when no longer needed.
- Abort fetches and cancel parsing/worker tasks when the reader closes, translation changes or the request becomes stale. Guard every state update against unmounted components and stale request IDs.
- Handle low-storage, low-memory, malformed JSON, slow I/O, offline startup, interrupted asset access and partial downloads. Provide retry without destroying valid cached data.
- Never write large Bible JSON, model archives or audio buffers into synchronous localStorage. Use app-appropriate asynchronous storage and versioned asset management.
- Measure memory and startup impact on representative low-memory Android hardware. Record before/after baseline and peak memory for opening the reader, changing translation and starting narration. Any OOM or renderer kill is a release blocker.

### 14.3 Async work, lifecycle and concurrency
- Every network/file/model operation must define timeout, cancellation, stale-result handling and a bounded retry policy. Retries must use backoff and must not create parallel duplicate jobs.
- Prevent double taps and duplicate start operations while a request is in flight. Show a truthful busy state and keep controls responsive.
- On app background/foreground, screen lock, audio-focus loss, route changes, chapter changes, navigation away, activity recreation and process recreation, explicitly decide whether to pause, resume, cancel or restore. Never leave zombie workers or audio sessions.
- Worker/native bridge messages must be schema-validated and correlated to the active session. Unknown, malformed or late messages must be ignored safely and logged without exposing personal data.
- Native bridges must validate arguments, check runtime availability and permissions, catch platform exceptions, close file descriptors/audio tracks and release resources in finally/teardown paths.
- Avoid multiple independent warm-up tasks. Warm only the selected or explicitly requested engine; cap concurrency and cancel warm-up when no longer relevant.

### 14.4 Narration/audio acceptance parameters
- Do not show Ready or Playing until the model is verified, runtime initialized, audio output is available and the first valid audio frame is ready to play.
- For every advertised voice, test the actual selected speaker/voice ID through the final synthesis path. Do not silently substitute another voice. Persist exact engine and voice IDs, not display labels alone.
- Audio output must be finite, non-empty, within supported sample-rate/channel/encoding bounds and checked for invalid values before playback. Bound audio buffer duration/size and stream or chunk long readings where supported.
- Pause must preserve the current session position; Resume must continue the same session; Stop must cancel generation and output, release resources and reset state. Repeated actions must not overlap audio.
- Handle audio focus, wired/Bluetooth route changes, volume/mute, interruptions, TTS engine missing/unavailable, model corruption, permission denial, unsupported language and no-output-device cases with clear feedback and safe fallback.
- Device TTS is the fallback when AI narration is unavailable. Do not promise Twi AI narration unless a validated Twi model is actually present; explain when device voice is used.
- Measure time-to-first-audio, synthesis latency, playback continuity, cancellation latency and memory. Establish device-class baselines and prevent regressions; report measured values rather than invented performance claims.

### 14.5 UI, navigation and accessibility
- Every interactive control must have a defined action, loading/disabled state, success/failure feedback and accessible name/role/state. No decorative or nonfunctional controls may be presented as working features.
- All screens must handle loading, empty, offline, permission-denied, unsupported, error and retry states. Errors must not silently disappear.
- Maintain minimum platform-recommended touch target sizes, keyboard/screen-reader navigation, visible focus, readable contrast and font fallback for Twi/Unicode glyphs.
- Avoid layout overflow, clipped controls, unbounded menus, text overlap and state loss on rotation or process recreation.
- Opening/closing the Bible, switching tabs and returning to the dashboard must preserve authentication, church workspace, scroll/navigation state where intended, and all saved data.
- User-facing errors must not expose stack traces, tokens, file paths, model internals or personal data. Diagnostic logs must redact secrets and sensitive user content.

### 14.6 Gallery, image and font asset validation
- Validate image MIME type from file content where possible, supported format, dimensions, decoded pixel count and maximum file size before storing. Reject malformed, decompression-bomb, unsupported or corrupt images gracefully.
- Handle picker cancellation, revoked URI access, missing files, rotation/crop failures and app restart. Store a managed private copy and verify it can be decoded before committing the selected wallpaper setting.
- Keep wallpaper selection transactional: retain the previous valid wallpaper until the new image has been validated and persisted. On failure, restore the previous valid theme.
- Font files must have verified source/licence metadata, unique font identity and supported glyph coverage. Validate that every advertised font is actually loaded and rendered; fall back safely when unavailable.
- Prevent untrusted image/font files from being interpreted as executable content. Do not request broad gallery permissions when a system picker is available.

### 14.7 Persistence and data safety
- Validate and version appearance/narrator settings. Handle missing, old, corrupt or partially written settings with safe defaults and preserve other valid settings.
- Write settings atomically where supported. Do not replace the last known-good value until the new value has passed validation.
- Do not store Bible settings in church financial/member records or mix user scopes. Do not change church database schemas for appearance preferences unless separately specified and approved.
- Never clear all app data, authentication, Bible notes, bookmarks, progress, church records or offline queues as a crash workaround.
- Test upgrade from the previous installed release using the same package ID and permanent signing certificate; verify data remains intact and installation is update-compatible.

### 14.8 Required test matrix
Every change must pass applicable tests across:
- Android: supported ABI builds, minimum supported Android version, current Android version, low-memory device/emulator, normal device, process background/foreground and activity recreation.
- Network: online, offline, slow, intermittent, request timeout, interrupted download and retry.
- Storage: normal, low storage, corrupted/missing asset and app restart.
- UI: first open, repeated open/close, rapid repeated taps, navigation away during load, translation/book/chapter changes, rotation, dark/light appearance, large font and screen reader.
- Narration: each advertised engine and voice, first play, repeated play, pause/resume/stop, chapter transition, interruption, background/foreground, route change, unavailable model, corrupt model and fallback.
- Data: all 66 books and 1,189 chapters per complete translation; representative first/middle/last chapters; search, compare, bookmarks, notes, study, retake and completion.
- Appearance: all solid themes, gradient extremes, wallpaper apply/replace/clear, picker cancellation and failure, opacity 0/100, every font, text size extremes, text colour and contrast.
- Regression: login, dashboard, church switching, member/finance/attendance/secretary workflows and offline sync remain unaffected.

### 14.9 CI and release gates
- CI must run formatting/lint, type checking, unit tests, data-integrity validation, web build, Android debug build and Android release build/signature validation for the scoped change.
- Add Android instrumentation/Espresso smoke coverage on an emulator: install/launch app, authenticate with a test fixture, open Bible, assert first scripture content is visible, navigate a book/chapter, return to dashboard, reopen Bible, and assert process remains alive.
- Capture Logcat for fatal exceptions, native crashes, ANRs, WebView renderer exits and out-of-memory events during the smoke test. Fail the job on fatal/ANR/renderer death.
- Verify APK package ID, version, ABI contents, signing certificate SHA-256 and update compatibility against the permanent release identity. Never use a debug-signed APK as a release candidate.
- Produce a release evidence report listing commit SHA, workflow IDs, job conclusions, test counts, artifact checksums, signing-certificate fingerprint, device/emulator profile and explicit untested items.
- Keep the last known-good artifact until the new candidate passes. Do not publish or merge automatically.
- A successful compile, lint run, web test, debug APK or signed APK upload is not proof of Android runtime correctness. The Bible-open instrumentation smoke test is a mandatory release gate. Physical-device tests must be separately reported; never fabricate them.
- If the required emulator/device test cannot run, mark the release candidate BLOCKED/NOT FULLY VERIFIED, list the missing evidence and do not claim the crash is fixed.

### 14.10 Acceptance criteria for this crash repair
- Opening Bible no longer terminates the process or closes the whole app.
- Bible reader code and optional narrator runtimes are not initialized on unrelated startup paths.
- Full translation loading does not trigger concurrent whole-corpus memory spikes.
- Any reader render, data, worker, native bridge or narration failure is contained and provides recovery without losing app data.
- The automated Android Bible-open smoke test passes twice in the same installed process, including close/reopen navigation.
- No fatal Logcat entry, ANR, WebView renderer termination or OOM occurs during the test.
- The same signed release identity can update the prior installed version and preserves existing data.
