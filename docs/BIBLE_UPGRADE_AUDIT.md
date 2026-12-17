# Bible Experience Upgrade — Initial Repository Audit

Audit target: `feature/offline-bible-experience-20261217`
Base commit: `1e5e38a0b0cf61ab127d79c437364a3adbbdd964`
Package ID: `org.ecclesiaregister.app`

## Confirmed existing foundations

- The Bible is already a React module at `src/components/OfflineBibleModule.tsx`, mounted from `src/App.tsx`.
- The module already supports book/chapter selection, translation selection, English/Twi comparison, text sizing, local reading-position memory, verse bookmarks, personal notes, search, and authorized JSON translation import.
- Existing bookmark and note persistence is supplied through the app's workspace state and callbacks. These integrations must be preserved.
- The app has a native Android WebView bridge for Whisper speech recognition in `SpeechNativeBridge.kt`. This is speech-to-text, not text-to-speech, and must not be repurposed or broken.
- Android application ID is `org.ecclesiaregister.app`; min SDK is 24; the Android project uses Kotlin and Gradle Kotlin DSL.
- The recovery branch includes the React/WebView Android app and CI workflows.

## Confirmed gaps

- `src/data/bibleData.ts` contains starter passages, not a complete 66-book Bible corpus.
- `OfflineBibleModule.tsx` attempts to load `bibles/kjv.json`, `web.json`, `asv.json`, `bbe.json`, and `twi_asante.json` from the public base path. The audited branch tree does not contain those Bible bundle files. The UI therefore has an explicit incomplete-bundle fallback.
- The existing Bible module has no chapter Study control, no 10-point assessment flow, and no chapter completion control or persisted completion history.
- The existing Bible module has no Listen player, speech synthesis service, verse playback highlighting, voice selector, or voice-model manager.
- The Android manifest currently declares microphone permission for existing recognition. A dedicated media playback implementation and its lifecycle/notification behavior have not yet been added.

## Integration decision

- Keep the existing React Bible module and its app-level bookmark/note callbacks.
- Add new Bible-specific state and services without changing unrelated church-management modules.
- Keep the existing Whisper recognition bridge separate from the new TTS path.
- Evaluate sherpa-onnx as the speech runtime. HayaiTTS is a valuable Android reference, but its application is GPL-3.0; do not copy its application code wholesale. Review the licences of the runtime, each model, and each voice independently before distribution.
- Treat the KJV corpus as a separately validated, offline data asset. Validate all 66 books, 1,189 chapters and 31,102 verses, plus per-book chapter/verse sequence integrity, before declaring it complete.
- Keep model weights out of the initial APK where practical; provide explicit, checksum-verified model downloads and clear offline-ready status.

## Safety and preservation rules

- Personal voice profiles must only be created from a voice the user owns or has explicit permission to use; apply appropriate guardian permission for minors.
- Keep voice recordings and profiles local, protected, and deletable.
- Preserve existing translations, notes, bookmarks, app data, package ID, signing configuration, and update compatibility.
- Work only on this feature branch. Do not merge into `main` without explicit user approval.

## Next implementation sequence

1. Build the Bible reader UI and functional Study / Complete controls while preserving existing features.
2. Add a validated full KJV asset and offline integrity tests.
3. Add an isolated TTS interface and model-management layer.
4. Integrate a verified offline neural narrator and optional permitted voice cloning.
5. Add background audio playback, regression tests, and signed Android CI build.
