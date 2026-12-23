# Implementation Plan: Professional Bible Reader

## Baseline
- Existing UI: `src/components/OfflineBibleModule.tsx`.
- Existing narrator routing/catalogue: `src/services/bibleNarrationCoordinator.ts`, `src/services/bibleNarratorCatalog.ts`.
- Existing neural engine: `src/workers/tinyVoca.worker.ts`, Android `BibleNeuralModel*` classes.
- Existing Kokoro engine: Android `BibleKokoroModelCatalog.kt`, `BibleKokoroModelBridge.kt`, `BibleKokoroTtsBridge.kt`.
- Device fallback: Android `BibleTtsNativeBridge.kt`.
- WebView bridge registration: `MainActivity.kt`.
- Preserve the existing package ID, minSdk, ABIs, permanent signing setup, translations and Bible data.

## Design
1. Keep all narrator engines behind explicit adapters. Add a common playback state contract and a single active playback session. Do not let more than one engine own playback at once.
2. Audit Kotlin Kokoro native generation and AudioTrack lifecycle; add defensive validation, cancellation, cleanup and event correlation. Keep the worker-based TinyVoca path separate and ensure voice is propagated through its full model synthesis call.
3. Add testable pure helpers for voice catalogue validation, voice-ID mapping, settings persistence and theme/font definitions.
4. Refactor the Bible reader into a compact reader shell with a dedicated settings panel/drawer. Preserve current Study, Complete, search, translation compare, bookmark and note actions.
5. Add a local, validated theme catalogue: 12 solid colours, configurable two-colour gradients, bundled licensed wallpapers, opacity, 20 distinct local fonts, size and text colour. Do not use remote font or wallpaper dependencies.
6. Add targeted tests and run full repository CI and Android build. Physical-device playback remains a separately reported manual gate.

## Implementation sequence
- First identify and repair playback crashes and selection bugs.
- Then add narrator previews and move narrator settings into the dedicated settings view.
- Then compact the reader layout and add appearance customization.
- Finally test, inspect the scoped diff, update Spec Kit task/checklist records and prepare a permanently signed APK only if the existing signing credentials validate.

## Risk controls
- Kokoro's existing archive is large; avoid duplicate copies and avoid holding unnecessary model/audio buffers in memory.
- AudioTrack / WebAudio / worker lifecycle changes must be cancellable and idempotent.
- Do not report five distinct voices until every real speaker ID has been synthesized and compared.
- Do not claim 20 fonts until 20 distinct licensed font files are bundled and used by the reader.
- Do not report physical phone validation from CI results.


## Expanded Christian wallpaper implementation
1. Replace CSS-only Christian wallpaper placeholders in the photo-wallpaper menu with 20 targeted Google Images discovery choices matching the user's reference styles.
2. Add secure user-gallery selection through Android's existing WebView file chooser and browser file-input fallback. Copy the selected image into app-private IndexedDB storage, persist its reference, preview/apply/replace/clear it, and handle cancellation, large/invalid files, decode errors and missing files.
3. Keep custom gallery photos, solid themes and configurable gradients as distinct selectable background modes. Apply a readable overlay and contrast safeguards.
4. Test the 20 search choices, picker flow, persistence, fallback and readability; separately document Android hardware validation.


## Scripture integrity, fast playback and retake controls
- Harden USFM word-field cleanup to preserve lemma text and remove Strong's/morphology metadata, with build-time self-tests and whole-corpus artefact checks.
- Replace the native font select with a bounded, anchored font menu; each row is rendered in its own font family.
- Trace and profile time-to-first-audio across TinyVoca/Kokoro and device TTS. Warm model/runtime off the UI thread, preflight first audio, reuse initialized engines and keep state truthful.
- Verify Pause/Resume/Stop cancellation and continuity. Add a Retake action after study scoring while preserving the prior score indicator.


## Mandatory reliability engineering and verification plan
- Define the reader as an isolated feature boundary with lazy code loading, a render error boundary, and explicit guards for asynchronous, worker and native failures. Error boundaries do not replace async error handling.
- Build a typed lifecycle contract for each narration engine and one correlated active session. Use cancellation tokens/session IDs, idempotent cleanup and bounded concurrency.
- Replace eager whole-corpus loading with on-demand translation/chapter access and bounded caches. Profile heap/native memory, bitmap/audio buffers and model warm-up on low-memory Android.
- Validate source and generated assets (schema, corpus counts, hash, file size, decodeability, licence metadata and glyph coverage) before they can be marked ready.
- Add test seams for timeouts, aborts, corrupt files, stale events, denied permissions, no audio output, renderer restart and low-storage conditions.
- Use atomic persistence and keep the previous valid wallpaper/settings until a new value validates. Preserve all existing church and Bible data.
- Extend CI with Android emulator instrumentation that launches, opens, navigates, closes/reopens the Bible, checks process survival and scans Logcat for fatal, ANR, renderer and OOM signals.
- Release evidence must identify exact commit, workflow/job results, test coverage, APK checksums, package ID, ABI set, permanent signing fingerprint, emulator/device profile and manual gaps.
- Any missing mandatory runtime test means NOT FULLY VERIFIED/BLOCKED; never equate compilation or artifact upload with a verified Android app.
