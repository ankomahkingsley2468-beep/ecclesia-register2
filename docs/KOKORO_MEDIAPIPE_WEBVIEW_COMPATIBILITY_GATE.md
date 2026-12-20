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


## Follow-up inspection — 20 December 2026

A source inspection of the current branch found useful WebView infrastructure already present:

- `MainActivity.kt` creates a `WebViewAssetLoader` for the trusted `https://appassets.androidplatform.net` origin.
- It registers `/models/` with `BibleNeuralModelPathHandler`, and exposes the existing `EcclesiaNeuralModel` JavaScript bridge.
- WebView file/content access is disabled, mixed content is blocked, and navigation is restricted to the local app origin or external browser hand-off.
- However, `BibleNeuralModelPathHandler` currently accepts only the exact TinyVoca filename and obtains the file through `BibleNeuralModelCatalog.spec`. It is not a generic multi-model route. Do not change it until the Kokoro manifest and model access pattern are proven.

The current CI workflow has no Android emulator/instrumentation job. Its Android job compiles the APK and inspects the three ABI outputs; it does not launch the app or exercise WebView JavaScript/WASM. A green build therefore remains compile evidence only.

### Updated upstream model/runtime notes

- The current npm registry lists `@mediapipe/tasks-audio` 1.5.0 as the latest stable version, published within the last day. Treat 1.5.0 as a candidate to pin and test, not as an already validated Ecclesia dependency.
- The current Kokoro model card lists 54 voices across nine language/dialect front ends in the model bundle. The five English IDs selected for Ecclesia remain `af_heart`, `af_bella`, `af_nicole`, `am_fenrir`, and `bf_emma`.
- The CPU/GPU-compatible `kokoro_int8_fp16.litertlm` variant is documented for CPU and WASM CPU use. It is approximately 295 MB on disk and has a documented peak-memory range around 0.7–0.95 GB. This memory requirement is a material mobile-device risk and must be measured before offering the download.
- The GPU-oriented `kokoro_int8_gpu_fp16.litertlm` variant requires a supported GPU delegate for its intended performance. Do not assume Android WebView WebAssembly can use the native Android GPU delegate.
- The model card's nine locales still do not include Akan/Twi. Twi must continue to use the existing device voice/fallback.

### Revised next test sequence

1. Pin an exact MediaPipe Tasks Audio package version and bundle its WASM/runtime assets locally; verify no CDN request occurs at runtime.
2. Use the CPU/WASM-compatible Kokoro bundle as the initial WebView candidate, after its exact immutable revision, byte count, SHA-256, and licence notices are independently verified.
3. Add an isolated WebView compatibility probe using the existing trusted appassets origin and a dedicated model URL. It must not replace or mutate the TinyVoca route.
4. Add an Android emulator test job that opens the actual app WebView and verifies local WASM initialization and offline model loading. A browser-only Node test is insufficient.
5. Only after the emulator gate passes, run five-voice synthesis and distinctness checks, then benchmark on a physical arm64 Android device. The emulator result cannot substitute for physical-device memory/performance testing.

### Latest CI evidence

GitHub Actions run 293, commit `7a6270a072c0ac3eb32bbf36271137e2f1de4614`, completed successfully:
https://github.com/ankomahkingsley2468-beep/ecclesia-register2/actions/runs/50627096290

- Web/backend lint, build, and tests: passed.
- Android debug build and ABI inspection: passed.
- Candidate-specific audit jobs: skipped by branch conditions.
- No emulator, WebAssembly, Kokoro synthesis, or physical-device test ran.

The artifact is still an unsigned debug build, not a release APK. T013 remains open.


## Official Web API documentation update — 20 December 2026

The current Google Text-to-Speech documentation now explicitly documents the Web target:

- The Web SDK is installed as `@mediapipe/tasks-audio`; the documented API initializes `TextToSpeech.createFromOptions` and supports both full-clip synthesis and `synthesizeStream`.
- For Web, `baseOptions.modelAssetPath` may be a local path, URL, `Uint8Array` model buffer, or readable stream. The model filename must be preserved because it is used for model-type detection.
- The documented Web demo runs in a browser with WebAssembly. The demo notes model weights are cached after first download.
- The Web delegate can be CPU or GPU. GPU mode uses CPU/XNNPACK for Kokoro's acoustic stage and GPU for the vocoder, with CPU fallback; CPU mode is the default.
- Output is 24 kHz mono float32 PCM. Streaming and per-utterance voice selection are documented.

This improves confidence that a Web/WASM route exists in a standards-based browser, but it still does **not** prove that this particular Android System WebView version, on this app's trusted local origin, can initialize the runtime, read the locally stored model, and synthesize with networking disabled. That remains the exact T013 gate.

### Package pin candidate

The npm registry currently lists `@mediapipe/tasks-audio` version `1.5.0` as the latest stable release (published 19 hours before this check), Apache-2.0, with zero runtime dependencies shown by npm. This is a candidate exact version to test, not a dependency already installed in Ecclesia. Pin it exactly (never `latest`) only when the isolated WebView probe is added.

### Model memory decision

The current model card distinguishes:
- `kokoro_int8_gpu_fp16.litertlm`: approximately 295 MB; GPU vocoder path, approximately 0.35–0.5 GB peak memory.
- `kokoro_int8_fp16.litertlm`: approximately 295 MB; CPU-compatible path for WASM CPU and devices without a usable GPU, approximately 0.7–0.95 GB peak memory.

For an initial WebView compatibility probe, test the CPU-compatible model first so the test does not silently depend on WebGPU availability. Do not assume the GPU bundle will use GPU acceleration in Android WebView just because the device has a GPU. Test GPU separately if browser feature detection and the WebView implementation support it.

The exact immutable model repository revision, byte count, and SHA-256 have not yet been pinned in Ecclesia. Do not add a production download button or model manifest until these are verified from the actual model file.

### Evidence distinction

- **Confirmed by upstream docs:** Web API exists; WebAssembly browser demo exists; model can be supplied locally; streaming and voice selection are supported.
- **Not yet confirmed in Ecclesia:** Android WebView initialization; offline WASM loading; local model access; successful synthesis for all five selected voices; API 24/25 compatibility; memory/performance on physical phones.
