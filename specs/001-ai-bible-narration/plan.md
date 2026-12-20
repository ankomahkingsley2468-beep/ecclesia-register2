# Implementation Plan: AI Bible Narration

**Status:** Existing routing/fallback foundation is implemented. Kokoro 82M is now the selected five-voice quality candidate. Its Android integration is not yet implemented; the compatibility spike must pass before any voice is advertised as usable.

## 1. Existing-System Findings

- Existing React Bible reader: `src/components/OfflineBibleModule.tsx`.
- Existing optional narrator: TinyVoca GGUF, 7,988,384 bytes, F2/M2 speaker choices; verse audio runs in `src/workers/tinyVoca.worker.ts`.
- Existing Android model manager supports private app storage, explicit mobile-data choice, resumable partial downloads, SHA-256 verification, activation, and deletion.
- Existing native model bridge controls model install/status and Android media-session service.
- Existing device TTS bridge uses Android TextToSpeech with Locale.US.
- Android build links Sherpa-ONNX AAR v1.13.8, but the inspected live narration bridge does not yet invoke Sherpa inference.
- Android baseline: minSdk 24, targetSdk 35, app ID `org.ecclesiaregister.app`, ABI splits arm64-v8a/armeabi-v7a/x86_64.

## 2. Selected Model and Voice Set

**Selected candidate:** Kokoro 82M, packaged by LiteRT Community for MediaPipe Text-to-Speech.

Five English presets:
- Heart — `af_heart` (American English)
- Bella — `af_bella` (American English)
- Nicole — `af_nicole` (American English)
- Fenrir — `am_fenrir` (American English)
- Emma — `bf_emma` (British English)

The model package is a single approximately 295 MB file containing all voices and supported language front ends. This is one model download, not five separate downloads. The upstream model card states Apache-2.0 for the package. Keep attribution and notices, and recheck transitive runtime terms before distribution.

The package documents English plus Spanish, French, Italian, Brazilian Portuguese, Hindi, Mandarin, and Japanese. It does not document Akan/Twi; do not claim Twi support.

## 3. Android Compatibility Constraint

The upstream MediaPipe Android Kotlin example specifies API 26+ and arm64-v8a. Ecclesia Register must preserve minSdk 24 and all current ABI splits. Directly adding that native Android task as-is is not approved because it risks excluding API 24/25 devices and non-ARM64 APKs.

The upstream model documentation also provides a Web/JavaScript MediaPipe Tasks Audio route. First test a locally bundled WebAssembly/runtime route inside the existing Android WebView, with the model stored privately and served only through the trusted local origin. This is an experiment, not yet a proven architecture.

If the Web route fails offline, performance, memory, lifecycle, or audio quality gates, evaluate a Sherpa-ONNX-compatible Kokoro export/runtime or another supported adapter. Do not use `tools:overrideLibrary`, silently raise minSdk, or remove existing ABIs to force integration.

## 4. Provisional Architecture

1. Keep the platform-neutral narrator resolver and explicit device-TTS fallback.
2. Implement a Kokoro model manifest with pinned URL, exact byte count, SHA-256, required-file/format validation, and Apache-2.0 notices.
3. Reuse or safely extend the app-private model manager for resumable, verified download, atomic activation, progress, pause/retry, and deletion.
4. Prototype the documented MediaPipe Web/JavaScript TTS route using locally bundled runtime assets and an app-private model path.
5. Implement the five voice IDs as actual per-utterance synthesis options; do not use placeholder labels or mark voices ready before runtime checks pass.
6. Serialize audio synthesis/playback and support stop/cancel, pause/resume, verse transitions, audio focus, and Android lifecycle.
7. Keep existing TinyVoca and device TTS paths intact until Kokoro passes regression and device tests.

## 5. Model and Device Quality Gates

- Verify the exact model file, immutable revision, SHA-256, file size, and all code/model/runtime notices.
- Confirm model download and inference work with no network after installation.
- Benchmark initialization time, real-time factor, memory, storage, thermal behavior, and battery use on representative Android hardware, including the user's target phone when available.
- Compare the same Bible passage in all five voices for intelligibility, prosody, pronunciation, and meaningful voice distinction.
- Test low-memory handling and ensure the app falls back cleanly rather than crashing.
- Do not describe the voices as human-quality until listening review supports that claim.

## 6. Delivery Slices

### Slice A — Repository audit and candidate research
- Existing reader, bridges, model manager, Android baseline, and Sherpa dependency inspected.
- Kokoro 82M selected as the five-voice quality candidate.
- Native MediaPipe Android compatibility conflict documented.
- Web/WASM compatibility spike remains open.

### Slice B — Stable narrator abstraction and fallback
- Resolver, catalogue foundation, and focused fallback tests exist.
- Device TTS remains default and no-download fallback.
- Existing TinyVoca route remains protected during evaluation.

### Slice C — Kokoro compatibility and downloadable voices
- Prove a locally bundled Web/WASM runtime works in Android WebView, or select a compatible alternate runtime.
- Pin and audit the model package.
- Implement real download, verification, activation, selection, synthesis, and playback.
- Test all five voice IDs and airplane-mode operation.

### Slice D — Personal voice profile
- Separate consent, privacy, licensing, and local feasibility review.
- Do not start implementation until the on-device feasibility gate passes.

### Slice E — Regression and convergence
- Regression-test Bible reading, notes, bookmarks, translations, and existing narration.
- Test airplane mode, corrupt/partial downloads, low storage, interruptions, audio focus, lifecycle, and deletion.
- Run repository tests, type checks, and Android builds; fix and rerun failures.
- Perform physical-device audio review and record manual versus automated checks.
- Run Spec Kit analyze/converge and close remaining gaps.

## 7. Release Boundaries

- Work only on `feature/spec-kit-ai-bible-narration`.
- Do not merge to `main`, deploy, publish a public release, or distribute a signed release APK without explicit user approval.
- CI success does not replace physical-device audio testing.

See `kokoro-integration-decision.md` for the detailed model/compatibility decision and acceptance gates.
