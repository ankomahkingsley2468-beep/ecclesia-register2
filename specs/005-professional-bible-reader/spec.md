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
