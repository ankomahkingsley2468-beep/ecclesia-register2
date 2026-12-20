# Five AI Bible Narrator Candidates — Android Compatibility Gate

**Status:** Investigation in progress. No five-engine implementation is approved or complete.
**Base:** `feature/spec-kit-ai-bible-narration` (the branch that contains the TinyVoca screen in the user's screenshot).
**Working branch:** `feat/five-ai-narrators-validation`.
**Release policy:** Do not merge to `main`, deploy, or publish an APK without separate user approval.

## Why this audit exists

The screenshot corresponds to the existing TinyVoca implementation. The actual code in `src/components/OfflineBibleModule.tsx` offers only:
- Device-provided TTS.
- TinyVoca English-only with two speakers (F2/M2).
- A 7,988,384-byte model download.

The Android catalog in `BibleNeuralModelCatalog.kt` contains one TinyVoca model ID and two voices. It does not contain Kokoro, MeloTTS, Piper, F5-TTS, or OpenVoice entries. The five requested technologies are therefore not present as selectable engines in the installed screen.

## Candidate compatibility findings

| Requested candidate | What it actually is | Android/offline evidence | Current decision |
|---|---|---|---|
| Kokoro | Neural text-to-speech with multiple speaker IDs | sherpa-onnx documents Android TTS APKs for Kokoro and model downloads. | **Best next on-device prototype candidate.** Must pin exact English model, runtime, assets, licences, ABI support and test on the target phone. |
| Piper | Neural text-to-speech; voices are separate model assets | sherpa-onnx documents Android TTS support and converted Piper-family voice assets. The original rhasspy/piper repository is archived, so select a maintained compatible runtime and review each voice licence. | **Plausible on-device candidate.** Needs a specific maintained voice/runtime combination, provenance and physical-device tests. |
| MeloTTS | Multilingual text-to-speech model/library | Qualcomm AI Hub's MeloTTS-EN page currently says the model is not supported on any mobile chipset. Official usage is Python/PyTorch-oriented; no validated Ecclesia Android/WebView integration exists. | **Blocked for current Android offline build.** Do not display as downloadable until a tested mobile export/runtime exists. |
| F5-TTS | Flow-matching TTS model; official implementation uses PyTorch | Official pretrained weights are labelled CC-BY-NC-4.0. The official repository describes PyTorch/device-specific installation; no validated Android runtime or performance evidence exists for Ecclesia. | **Blocked for distribution/use in this build pending a suitable licence and Android runtime.** Do not silently substitute a cloud endpoint. |
| OpenVoice | Voice cloning/conversion system, not a standalone catalogue of fixed narrator voices | Official usage describes Linux/Python/PyTorch setup and use of a reference voice; it is primarily a voice-cloning/conversion stage. No validated on-device Android implementation exists in Ecclesia. | **Not equivalent to a fifth fixed narrator engine.** Keep separate from ordinary narrator selection; do not add voice-sample capture or cloning to this milestone. |

## Important distinction

The five names are not five interchangeable TTS engines:
- Kokoro, Piper and MeloTTS are TTS model families.
- F5-TTS is a TTS model with a substantial PyTorch inference stack and a non-commercial pretrained-weight licence.
- OpenVoice is a voice cloning/conversion system and requires a source voice; it is not simply another fixed-speaker narrator.

A menu containing five labels would be misleading if some entries do not synthesize locally on Android. The app must show only an engine/model that has actually passed its platform, offline, licensing, and playback gates.

## Implementation order

1. Preserve Device voice as the default and fallback.
2. Preserve TinyVoca F2/M2 during evaluation; do not remove it or claim its physical-device performance is verified.
3. Prototype Kokoro through a pinned Android-compatible runtime/model bundle.
4. Prototype one specific Piper voice through a pinned Android-compatible runtime/model bundle.
5. Reassess MeloTTS only if a reproducible Android CPU build/export is available.
6. Reassess F5-TTS only if a suitable weight licence and a mobile-capable inference implementation are established.
7. Keep OpenVoice outside the fixed narrator catalogue unless a distinct, consent-safe and locally runnable use case is established. It must not be counted as an ordinary fixed narrator.
8. Test the same English Bible passage across each viable voice, then verify airplane-mode synthesis, verse order, pause/resume, restart recovery, memory, CPU, heat, battery, pronunciation and storage on the target Samsung device.
9. Only after these gates pass, expose the validated choices in the UI with honest model size, language, voice, download, and installed status.

## Acceptance gates for every selectable AI narrator

- Exact immutable model and source revisions.
- Exact download size and SHA-256 independently verified.
- Model, voice, phonemizer/tokenizer, runtime and data licences reviewed separately.
- Supported Android API level and all Ecclesia ABIs verified.
- Real on-device synthesis; no placeholder label or cloud substitution.
- Successful synthesis with network disabled after installation.
- Voice sample/preview and selection cause an audible change in the generated voice.
- Real download progress, pause/resume/retry/delete behavior.
- Bounded audio memory use and stable continuous chapter playback.
- Device-TTS fallback remains available if model download or synthesis fails.
- English pronunciation review for scripture names, places, punctuation, numbers and references.
- No Twi support claim until an appropriate Twi voice/model passes native-speaker review.

## Evidence reviewed

- sherpa-onnx Android Kokoro model/APK documentation: https://k2-fsa.github.io/sherpa/onnx/tts/apk.html
- sherpa-onnx Kokoro English model and Android ABI builds: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kokoro-en-v0_19.html
- sherpa-onnx Android Piper-family model support reference: https://k2-fsa.github.io/sherpa/onnx/tts/apk.html
- Original Piper repository status and Android discussion: https://github.com/rhasspy/piper/issues/257
- Qualcomm AI Hub MeloTTS-EN mobile compatibility: https://aihub.qualcomm.com/mobile/models/melotts_en
- Official MeloTTS repository: https://github.com/myshell-ai/MeloTTS
- Official F5-TTS repository and model licence: https://github.com/SWivid/F5-TTS and https://huggingface.co/SWivid/F5-TTS
- Official OpenVoice usage and installation scope: https://github.com/myshell-ai/OpenVoice/blob/main/docs/USAGE.md

## Current outcome

This audit does **not** mark the five-engine request complete. Kokoro and Piper are the two strongest candidates for the next real Android/offline prototypes. MeloTTS and F5-TTS remain blocked by current mobile/runtime or licence constraints. OpenVoice is a different class of technology and is not counted as a fixed narrator. Continue evidence-based prototyping; do not create fake download buttons or claim all five are working.


## Verified next-prototype artifacts — 20 December 2026

The existing Android build pins sherpa-onnx AAR v1.13.8 and its reproducible build script. The Kotlin API at that exact upstream tag contains both `OfflineTtsKokoroModelConfig` and `OfflineTtsVitsModelConfig`, plus `OfflineTts.generate(text, sid, speed)`. This is sufficient API-level evidence for implementing both Kokoro and Piper/VITS through the existing native runtime; it is not evidence that the app currently does so.

### Kokoro prototype candidate

- Archive: `kokoro-int8-en-v0_19.tar.bz2`
- Immutable upstream release asset URL: `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-en-v0_19.tar.bz2`
- Exact archive bytes: `103,248,205`
- SHA-256: `c9f0dd393615805b0bab050c340834d5e684e732aec91c0e860cd30e982c08bd`
- Runtime config family: `OfflineTtsKokoroModelConfig`
- Language claim: English only for this candidate.
- Model page and speaker samples: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kokoro-en-v0_19.html

### Piper prototype candidate

- Archive: `vits-piper-en_US-lessac-medium-int8.tar.bz2`
- Immutable upstream release asset URL: `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-lessac-medium-int8.tar.bz2`
- Exact archive bytes: `20,969,179`
- SHA-256: `f1c6d0295cf16087b05f80fdca5b44daca5cd78e2c425d419a42ba34929805f9`
- Runtime config family: `OfflineTtsVitsModelConfig` (Piper-compatible VITS).
- Voice: one US English voice in this pinned package; do not label it male/female without verified upstream speaker metadata and listening review.
- The original voice/model licence must be checked separately from sherpa-onnx's Apache-2.0 runtime licence.

### Integration design decision

The current `BibleNeuralModelManager` installs one verified file and does not extract archives. These two upstream packages are `.tar.bz2` archives containing multiple runtime files. Do not pass either archive to the existing JavaScript GGUF worker or mark it installed using the existing single-file manager.

Before enabling either option:
1. Add a dedicated archive installer with safe path validation (reject absolute paths, parent traversal, symlinks and unexpected entries), bounded extracted size/file count, free-space checks, temporary staging, and atomic promotion only after every required file and digest is validated.
2. Store each model in its own private directory and maintain a per-model manifest; never reuse TinyVoca's filename, status or checksum.
3. Use the already-pinned sherpa-onnx AAR and a native Kotlin inference adapter. Run inference off the UI thread and stream/buffer bounded verse chunks rather than entire chapters.
4. Expose only verified installed models to the WebView. The UI must list a model only when its model-specific native adapter is ready.
5. Add unit tests for archive traversal, symlink rejection, unexpected files, incomplete downloads, digest mismatch, pause/resume, deletion and interrupted promotion.
6. Add Android instrumentation tests for model initialization, speaker enumeration, real audio generation, stop/release, language rejection and device fallback.
7. Measure actual performance and listen to the same scripture sample on the user's Samsung phone before declaring either narrator ready.

### Current implementation status

- Pinned sherpa-onnx Kotlin API supports Kokoro and VITS/Piper: **SOURCE-VERIFIED**.
- Exact release archive byte counts and SHA-256 values recorded above: **METADATA-VERIFIED**.
- Model archive contents and individual extracted-file digests: **NOT YET VERIFIED**.
- Secure archive installer: **NOT IMPLEMENTED**.
- Kokoro/Piper native inference bridge: **NOT IMPLEMENTED**.
- Bible UI selection/download integration: **NOT IMPLEMENTED**.
- Android automated runtime tests and physical-phone tests: **NOT RUN**.

Do not claim either candidate is implemented, installed, or working in Ecclesia until all gates above pass.


### Verified speaker metadata

The official Kokoro v0.19 English model page identifies 11 speaker IDs at 24 kHz:
- American female: `af` (ID 0), `af_bella` (1), `af_nicole` (2), `af_sarah` (3), `af_sky` (4).
- American male: `am_adam` (5), `am_michael` (6).
- British female: `bf_emma` (7), `bf_isabella` (8).
- British male: `bm_george` (9), `bm_lewis` (10).

The official Piper Lessac medium page reports one speaker at 22.05 kHz. The candidate must therefore be presented as one named voice, not as multiple male/female choices unless a different Piper voice model is selected and independently checked.

Official evidence: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kokoro-en-v0_19.html and https://k2-fsa.github.io/sherpa/onnx/tts/all/English/vits-piper-en_US-lessac-medium.html


## Source integration audit — existing native app

Reviewed the exact source files on `feature/spec-kit-ai-bible-narration`:

- `android/app/build.gradle.kts` already pins a local `sherpa-onnx-v1.13.8.aar` and includes it as an Android dependency. It also splits APKs for arm64-v8a, armeabi-v7a and x86_64. This is a strong foundation, but the AAR's presence alone does not mean any narrator is wired into the app.
- `BibleNeuralModelManager.kt` currently installs a single file using an immutable URL, byte count and SHA-256. It does not unpack multi-file `.tar.bz2` model archives. Its current path and manifest validation is for a single filename, so it must not be reused to install Kokoro/Piper archives.
- `MainActivity.kt` contains the Android WebView host and native app integration. A native narration bridge must be added carefully and registered only for the trusted local WebView origin.
- `bibleNarrationCoordinator.ts` already defines `sherpa-onnx` as a possible engine type and provides a resolver that avoids selecting an unavailable model. There is not yet a model-specific native adapter in the reviewed source.
- The existing Bible screen and TinyVoca integration must remain intact during the first native prototype.

### Next code milestone (not yet implemented)

**Milestone K1 — Kokoro native proof of concept**

1. Add a dedicated archive installer; retain the existing single-file manager unchanged for TinyVoca.
2. Add an immutable Kokoro model manifest with archive byte count/hash and the required extracted file list/hashes. Do not consider the archive verified merely because the release metadata lists an archive digest.
3. Add a Kotlin `OfflineTts` adapter configured with the exact Kokoro model files, voice file and tokens. Resolve the speaker ID from the official voice catalog, not from a display label.
4. Initialize/release the native TTS engine off the UI thread and ensure only one active native engine instance per model.
5. Add a narrow JavaScript bridge for model status, download progress, voice listing, preview, playback and stop; validate all input and avoid exposing arbitrary filesystem paths.
6. Add instrumentation tests for successful initialization, speaker enumeration, generated PCM, playback, cancellation, release/reinitialize and airplane-mode use.
7. Add an automated build/test workflow on the feature branch. If the repo has no suitable workflow, add a dedicated non-release validation workflow. It must not sign/publish a release APK.
8. Only then expose Kokoro in the Bible UI. Piper follows as a separate model configuration and must not be presented as another voice inside Kokoro.

### Why code was not changed in this continuation

The reviewed repository source proves that the existing downloader cannot safely install the multi-file model archives, and no archive extraction dependency or model-specific native inference bridge has yet been validated in the branch. Adding UI buttons or pointing the single-file installer at a compressed archive would create a false-positive feature and risk a broken model installation. The next change must introduce and test the dedicated archive/native path first.


## Reconciliation with the active Spec Kit decision — 20 December 2026

The active feature specification at `specs/001-ai-bible-narration/plan.md` and `tasks.md` selects **Kokoro 82M via the LiteRT Community / MediaPipe Text-to-Speech package** as the five-voice quality candidate, with the five intended presets `af_heart`, `af_bella`, `af_nicole`, `am_fenrir`, and `bf_emma`. It describes one approximately 295 MB package, not five separate model downloads. It also explicitly requires first proving a locally bundled Web/WASM route in the existing Android WebView while preserving minSdk 24 and all three ABIs.

The sherpa-onnx Kokoro INT8 archive and Piper Lessac archive documented earlier in this report are therefore **alternate runtime/model candidates for compatibility investigation**, not the currently selected implementation package. The sherpa archive's 11-speaker inventory is not the active five-voice selection. Do not mix the two model formats, manifests, speaker IDs, or download flows. If the MediaPipe Web/WASM compatibility spike fails, record that evidence and formally update the Spec Kit decision before switching to sherpa-onnx.

### Current CI evidence

The validation branch was added to the existing CI push triggers. GitHub Actions run **291** for commit `42468eb0cb5be68dceb09c6cb9643ba477ccc990` completed successfully on 20 December 2026. Both `web-and-backend-checks` and `android-debug-build` passed. Candidate-specific prototype/audit jobs were skipped by their branch conditions; this run does **not** prove Kokoro or Piper inference, model installation, or physical-device playback.

Run: https://github.com/ankomahkingsley2468-beep/ecclesia-register2/actions/runs/50624271481
