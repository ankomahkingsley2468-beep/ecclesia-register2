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
Provide a curated set of legally distributable Christian/nature backgrounds (e.g. sunrise, mountains, open Bible, peaceful landscapes). Bundle optimized assets or use already licensed local assets; do not require network after installation. Text contrast must remain readable.

### Custom theme
Allow a custom solid colour or gradient, user-selected wallpaper where supported, and background opacity.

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
