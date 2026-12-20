# Kokoro 82M Integration Decision

**Decision:** Kokoro 82M is the selected quality candidate for the five English narrator presets. This is an implementation target, not a claim that playback is integrated or device-validated.

## Required voices

| UI label | Kokoro voice ID | Locale |
|---|---|---|
| Heart | `af_heart` | American English |
| Bella | `af_bella` | American English |
| Nicole | `af_nicole` | American English |
| Fenrir | `am_fenrir` | American English |
| Emma | `bf_emma` | British English |

All five presets are contained in one model package. The model card documents a 295 MB package with all 54 Kokoro v1.0 voices and language front ends. The app should download one verified package, not five copies.

## Compatibility finding

The official MediaPipe Android Kotlin example for this package specifies `com.google.mediapipe:tasks-audio`, Android API 26+, and arm64-v8a. Ecclesia Register currently declares minSdk 24 and builds arm64-v8a, armeabi-v7a, and x86_64 APK splits. Directly adding the native Android task as-is would risk breaking the existing API/ABI support and is not acceptable.

The upstream model documentation also provides a Web/JavaScript MediaPipe Tasks Audio route. The next implementation spike must test whether this route can be bundled locally with the app and run in the existing Android WebView, including offline WASM/runtime assets and model access through app-private storage. This is the preferred compatibility-preserving experiment, not yet a proven solution.

If the Web route cannot meet offline, performance, memory, and playback-lifecycle requirements, evaluate a Sherpa-ONNX-compatible Kokoro export/runtime or another supported adapter before changing minSdk or dropping ABIs. Do not use `tools:overrideLibrary` or silently raise minSdk as a workaround.

## Model variants

- GPU-oriented: `kokoro_int8_gpu_fp16.litertlm` (about 295 MB).
- CPU/GPU: `kokoro_int8_fp16.litertlm` (about 295 MB; higher peak memory).

Select a variant only after testing the actual execution backend on target Android devices. A GPU package must not silently be presented as GPU accelerated if it falls back to CPU.

## Playback and safety requirements

- Device TTS remains the default and no-download fallback.
- Keep the existing TinyVoca path until Kokoro has passed regression tests; do not show unavailable voices as ready.
- All model files must be downloaded over HTTPS into app-private storage, resumed safely, size-checked, SHA-256 verified, and activated atomically.
- Voice selection must change the actual Kokoro voice ID, not merely the label.
- Serialize synthesis/playback; stop must cancel synthesis and audio; handle pause/resume, audio focus, lifecycle, and long Bible passages.
- No network is required after successful model installation.
- Do not claim human-level quality until users have auditioned all five voices on real target hardware.
- Do not claim Akan/Twi support. The selected Kokoro package lists English and eight other language/dialect groups but not Twi.
- Keep model attribution and Apache-2.0 notices with the distributed app/model.

## Acceptance gates

1. Build-time proof that all runtime assets are bundled and available offline.
2. Automated tests for catalogue mapping, model install/resume/hash/activation/deletion, and fallback routing.
3. Android ARM64 tests for initialization, memory, synthesis latency, streaming playback, cancellation, and app lifecycle.
4. A compatibility check confirming API 24/25 and non-ARM64 builds still compile and retain device TTS.
5. Listening review of the same Bible passage in all five voices; reject presets that do not sound meaningfully distinct or intelligible.
6. Full regression suite and signed testing build only after the above gates pass.

## Upstream references

- Model card and Android/Web integration: https://github.com/google-ai-edge/litert-lm/blob/main/omni/docs/Kokoro-82M.README.md
- MediaPipe Text-to-Speech Android guide: https://ai.google.dev/edge/mediapipe/solutions/audio/text_to_speech/android
- Model repository: https://huggingface.co/litert-community/Kokoro-82M
