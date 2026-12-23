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
1. Replace CSS-only wallpaper placeholders with a curated, licensed, optimized set of at least 20 distinct photographic/art image assets, retaining the user's existing six choices where suitable.
2. Include the reference-image styles: cross among dark rocks, cross against dramatic glowing/clouded sky, cross on a sunlit hill framed by trees, cross on a mountain under moody clouds, and reverent Jesus-centred artwork; add varied Christian/nature scenes without repetitive duplicates.
3. Add an external Google Images discovery action. It opens a prefilled Christian-wallpaper search; users download images themselves. Never scrape Google or bundle third-party results without a verified licence.
4. Implement secure user-gallery selection through Android Photo Picker and a browser file-input fallback. Copy the chosen image into app-private storage, persist its reference, preview/apply/replace/clear it, and handle cancellation, large/invalid files, decode errors and missing files.
5. Keep custom gallery images, bundled photographic wallpapers, solid themes and configurable gradients as distinct selectable background modes. Apply a readable overlay and contrast safeguards.
6. Test the actual image assets, picker flow, persistence, fallback and readability; separately document Android hardware validation.


## Scripture integrity, fast playback and retake controls
- Harden USFM word-field cleanup to preserve lemma text and remove Strong's/morphology metadata, with build-time self-tests and whole-corpus artefact checks.
- Replace the native font select with a bounded, anchored font menu; each row is rendered in its own font family.
- Trace and profile time-to-first-audio across TinyVoca/Kokoro and device TTS. Warm model/runtime off the UI thread, preflight first audio, reuse initialized engines and keep state truthful.
- Verify Pause/Resume/Stop cancellation and continuity. Add a Retake action after study scoring while preserving the prior score indicator.
