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
