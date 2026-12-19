# Implementation Plan: AI Bible Narration

**Status:** Updated after source audit and official model/runtime research. KittenTTS Nano 0.8 INT8 is the first mobile-size prototype candidate; Kokoro v0.19 is the quality comparison. Neither is approved for production packaging yet.

## 1. Existing-System Findings

- Existing React Bible reader: `src/components/OfflineBibleModule.tsx`.
- Existing optional narrator: TinyVoca GGUF, 7,988,384 bytes, F2/M2 speaker choices; verse audio runs in `src/workers/tinyVoca.worker.ts`.
- Existing Android model manager supports private app storage, explicit mobile-data choice, resumable partial downloads, SHA-256 verification, activation, and deletion.
- Existing native model bridge controls model install/status and Android media-session service.
- Existing device TTS bridge uses Android TextToSpeech with Locale.US.
- Android build links Sherpa-ONNX AAR v1.13.8. The pinned upstream C API header contains Kokoro, Kitten, and Supertonic TTS configuration structures. Current Ecclesia narration bridge does not yet invoke Sherpa inference.
- Android baseline: minSdk 24, targetSdk 35, app ID `org.ecclesiaregister.app`, ABI splits arm64-v8a/armeabi-v7a/x86_64.

## 2. Provisional Architecture

1. **Narrator catalogue:** versioned metadata for each approved model/voice: ID, display label, gender presentation where appropriate, language/accent, model version, source, licence, checksum, download size, runtime, and device requirements.
2. **Narration adapter interface:** stable app-facing interface for availability, install state, preview, synthesis, stop, and cleanup. Keep device TTS, current TinyVoca, and future Sherpa-ONNX behind explicit adapters.
3. **Model asset manager:** generalize existing verified manager for multi-file manifests; download to temporary storage, verify checksum, validate all required files, atomically activate, report actual progress, and delete safely.
4. **Sherpa-ONNX prototype:** first integrate Kitten Nano 0.8 INT8 (about 25 MB, eight voices) using the pinned AAR; compare Kokoro v0.19 (11 voices, much larger official package) if target storage/performance permits.
5. **Playback coordinator:** serialize verse/chunk requests, handle pause/resume/stop, audio focus, app lifecycle, and safe fallback.
6. **Personal voice profile manager:** separate opt-in own-voice workflow. Local-only processing and storage by default; no upload of audio/embeddings.
7. **Bible UI:** preserve existing controls and add only validated narrator choices/download/profile management.

## 3. Model Evaluation Gate

- **Kitten Nano 0.8 INT8:** first mobile-size prototype; 25 MB, eight male/female voices, Apache-2.0 model card; verify exact asset terms and output quality.
- **Kokoro v0.19:** quality comparison; Apache-2.0 model card, 11 English speakers, but official FP32 model is about 330 MB plus phonemizer assets.
- **Supertonic 3:** multilingual comparison; 31 languages/10 speakers, but upstream repository is archived and model terms are OpenRAIL.
- **Piper:** per-voice model card and dataset provenance required; engine is GPL-3.0-or-later.
- **MeloTTS:** MIT and English accent variants; no confirmed first-party Android Kotlin runtime path.
- **OpenVoice:** separate own-voice research only; no validated Android local runtime.
- **F5-TTS:** official pretrained weights CC-BY-NC; excluded from general app distribution.
- Keep TinyVoca as the existing compact neural option during comparison. Device TTS remains permanent no-download fallback.

## 4. Delivery Slices

### Slice A — Repository audit and evidence (completed as desk research)
- Trace current Bible Listen through UI, Web Worker, Kotlin bridge, model manager, path handler, and media service.
- Identify current model files, runtime, download source, checksums, and tests.
- Record Android baseline and inspect Sherpa AAR availability.
- Review candidate code, model, and voice licences and Android runtime evidence.
- Physical-device benchmarks and final model selection remain open.

### Slice B — Stable narrator abstraction and fallback
- Define adapter contracts and test default selection/fallback before introducing another model.
- Keep existing TinyVoca and device TTS routes working.
- No model-specific UI should be advertised until the model can actually install and play.

### Slice C — Downloadable narrator catalogue
- Prototype Kitten Nano 0.8 INT8 through Sherpa-ONNX.
- Compare Kokoro if device storage/performance permits.
- Add only model/voice entries passing licence, device, and pronunciation gates.
- Implement verified multi-file downloads, progress, interruption recovery, activation, deletion, and offline checks.
- Test on physical ARM64 Android hardware.

### Slice D — Voice profile feasibility and privacy
- Evaluate OpenVoice or another compatible own-voice approach for fully local operation.
- Prototype only with explicit user consent; no cloud upload by default.
- Implement profile creation, preview, selection, and deletion only after feasibility and privacy checks pass.
- If on-device support is not feasible, report the limitation rather than silently using a cloud service.

### Slice E — Quality assurance and convergence
- Regression-test Bible reading, notes, bookmarks, translations, and existing narration.
- Test airplane mode, corrupt/partial downloads, low storage, interruptions, audio focus, lifecycle, and deletion.
- Run repository tests, type checks, and Android build; fix and rerun failures.
- Perform physical-device audio review and record manual versus automated checks.
- Run Spec Kit analyze/converge and close remaining gaps.

## 5. Release Boundaries

- Work only on `feature/spec-kit-ai-bible-narration`.
- Do not merge to `main`, deploy, publish a public release, or distribute a signed release APK without explicit approval.
- CI success does not replace physical-device audio testing.
