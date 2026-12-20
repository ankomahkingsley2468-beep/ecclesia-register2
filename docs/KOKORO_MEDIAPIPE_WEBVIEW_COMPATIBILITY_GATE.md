# Kokoro MediaPipe WebAssembly Compatibility Gate

**Review date:** 20 December 2026  
**Working branch:** `feat/five-ai-narrators-validation`  
**Reviewed commit:** `67324aaa3968fa6a5254fff0728409d66384a383`  
**Status:** Source-level API confirmed; Android WebView offline compatibility is NOT yet proven. Do not expose Kokoro voices as ready.

## Verified upstream facts

Google AI Edge's current MediaPipe Text-to-Speech documentation describes:
- A Web JavaScript API from `@mediapipe/tasks-audio`.
- A `FilesetResolver.forAudioTasks(...)` WebAssembly fileset.
- `TextToSpeech.createFromOptions(...)`, `synthesize`, and `synthesizeStream`.
- A local model path through `baseOptions.modelAssetPath`; the Web API also accepts a URL.
- Kokoro-82M in a single approximately 295 MB `.litertlm` bundle, with Apache-2.0 model-package licensing.
- Nine documented locales: `en-US`, `en-GB`, Spanish, French, Italian, Brazilian Portuguese, Hindi, Mandarin, and Japanese.
- 24 kHz mono float PCM output.

The five selected English voice IDs are `af_heart`, `af_bella`, `af_nicole`, `am_fenrir`, and `bf_emma`. The model's published locale list does not include Akan/Twi; the app must not claim Twi narration.

Official documentation:
- https://developers.google.com/edge/mediapipe/solutions/audio/text_to_speech
- https://huggingface.co/litert-community/Kokoro-82M
- https://github.com/google-ai-edge/mediapipe-samples/tree/main/examples/text_to_speech/android

## Compatibility findings for Ecclesia

The Android sample for the native MediaPipe route specifies Android API 26+ and arm64-v8a. Ecclesia must preserve minSdk 24 and the existing arm64-v8a, armeabi-v7a, and x86_64 ABI splits. Therefore, the native Android sample cannot be adopted unchanged.

The Web API is a plausible route around the native API/ABI restriction, but documentation of a browser API is not proof that it runs in this app's Android WebView. The current app does not depend on `@mediapipe/tasks-audio`, does not bundle its WASM files, does not install the Kokoro model, and has no Kokoro inference adapter.

The current GitHub Actions Android job proves that the existing app compiles with its current dependencies. It does not instantiate MediaPipe WebAssembly, run Kokoro inference, test offline model access, or test the target Samsung device.

## Required proof before implementation is considered complete

1. Pin an exact `@mediapipe/tasks-audio` version and vendor/bundle every required WASM/runtime asset locally. No CDN request may be required after installation.
2. Pin the exact Hugging Face model revision, exact file size, SHA-256, filename, model licence, and all runtime/transitive notices. Do not invent a checksum or use a moving `latest` reference.
3. Establish a safe local model URL/path accessible from the app's trusted WebView origin and verify CORS/MIME requirements without exposing app-private files to untrusted origins.
4. Build a minimal compatibility probe in the existing Android WebView. It must initialize the WASM fileset and load the model with network disabled.
5. Synthesize the same short test sentence using each of the five speaker IDs and verify non-empty PCM output and distinct voice selection.
6. Verify the probe does not raise minSdk, remove any current ABI, or interfere with the existing device-TTS and TinyVoca paths.
7. Run the probe on Android API 24/25 compatibility coverage where feasible and on a physical arm64 Android device. Record startup time, first-audio delay, real-time factor, peak memory, crashes, and thermal behavior.
8. Only after these checks pass may the model manager, voice selector, and playback integration be implemented and exposed.

## Current decision

**Do not mark T013 complete.** The official Web API and model format are confirmed, but local WASM bundling, Android WebView initialization, offline inference, model checksum, and device performance remain unverified.

Do not add the five Kokoro entries to the ready/selectable catalogue, do not create download buttons, and do not replace the existing device voice or TinyVoca route. If the WebView probe fails any compatibility or resource gate, record the failure and formally revise the Spec Kit runtime decision before adopting a different runtime.

## Latest CI evidence

GitHub Actions run 292:
https://github.com/ankomahkingsley2468-beep/ecclesia-register2/actions/runs/50624898484

Commit: `67324aaa3968fa6a5254fff0728409d66384a383`

- Web/backend checks: passed.
- Android debug APK compile: passed.
- Architecture-specific APK inspection: passed.
- Unsigned debug APK artifact preservation: passed.
- Candidate-specific research/audit jobs: skipped by branch conditions.

The run produced artifact `ecclesia-debug-apks-by-architecture` (120,961,710 bytes), expiring 27 December 2026. It is an unsigned debug artifact, not a release APK.

No merge to `main`, production deployment, or signed release publication is authorized by this report.
