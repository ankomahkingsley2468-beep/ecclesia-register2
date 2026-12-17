# Ecclesia Register — Neural Bible Narrator Model Evaluation

Status: research gate for the next implementation stage. No neural model is included in the APK yet.

## Confirmed direction

Use the sherpa-onnx Android runtime as the first integration candidate. The upstream project has Kotlin/Java TTS APIs and an Android Kokoro demo; the project changelog records the Kotlin/Java Kokoro API and Android demo additions. Pin a tested runtime release rather than using a floating version.

- Runtime: https://github.com/k2-fsa/sherpa-onnx
- Android examples: https://github.com/k2-fsa/sherpa-onnx/tree/master/android
- Runtime licence: Apache-2.0 (verify the exact release and bundled native dependencies before shipping).

## Model candidates and trade-offs

### Kokoro English

Kokoro remains the quality-first candidate for the default English narrator. A recent independent Android implementation reports a multilingual Kokoro archive around 333.7 MiB and installed storage around 382.6 MiB. This is a third-party measurement, not a guarantee for the exact model revision Ecclesia will use.

- Source for size evidence: https://github.com/chrissotraidis/openmobiletts/blob/main/android/README.md
- Do not pin or redistribute that archive until the exact upstream model revision, voice licence, required companion files, and redistribution terms are verified.

### Smaller English models

The same independent Android implementation reports experimental Kitten Mini and Kitten Micro packages around 64.4 MiB and 42.4 MiB respectively, with installed footprints around 94.9 MiB and 59.8 MiB. These are promising low-storage experiments, not yet approved as Ecclesia's default because voice naturalness, pronunciation, runtime stability, and model licence must be tested independently.

- Evidence: https://github.com/chrissotraidis/openmobiletts/blob/main/android/README.md
- The sherpa-onnx changelog records Kotlin/Java and Android support work for KittenTTS; pin a compatible release and verify APIs against its actual source.

## Required implementation sequence

1. Add the pinned sherpa-onnx Android runtime/AAR and native libraries for the app's existing ABI filters. Confirm the AAR's native ABI coverage and Android minimum SDK compatibility.
2. Implement a separate neural-TTS engine abstraction. Keep `BibleTtsNativeBridge.kt` as the clearly labelled system-TTS fallback until the neural engine passes tests. Keep Whisper speech-to-text untouched.
3. Add an app-private model manager: download only after user action, temporary-file staging, SHA-256 verification, atomic install, pause/resume/retry, available-storage check, delete, and offline-ready status. Wi-Fi-only by default; mobile-data download must require explicit opt-in.
4. Add bounded synthesis on a background executor and a player queue that preserves verse order. Do not load all chapter audio into memory.
5. Test synthesis with network disabled, interruption/recovery, low storage, corrupted download, process recreation, and all supported Android ABIs.
6. Measure cold start, synthesis speed, peak memory, heat and battery on representative physical devices before choosing the default voice.

## Licensing and release gates

- Runtime licence does not grant rights to model weights, voices, phonemizers, tokenizers, or training data.
- Record immutable model revision, exact archive URL, SHA-256, model/voice licence, attribution text, and redistribution permission in a checked-in provenance ledger.
- If any model or dependency has unclear redistribution rights, do not ship it in the APK or download catalog.
- Keep the Bible reader fully usable when no neural model is installed or model download fails.
- Do not claim that neural narration, background playback, or lock-screen controls work until implemented and tested on a physical Android device.

## Personal voice feature

Personal voice creation is out of scope for this narrator milestone. It must remain a separate opt-in feature with explicit permission for the voice being used, guardian permission for teen accounts, local-only storage by default, and clear preview/delete controls. No voice samples are uploaded or used for training by default.
