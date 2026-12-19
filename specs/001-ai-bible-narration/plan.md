# Implementation Plan: AI Bible Narration

**Status:** Updated after source audit and official model/runtime research. Kokoro/Sherpa-ONNX is the leading English TTS prototype, not yet approved for production packaging.

## 1. Existing-System Findings

- Existing React Bible reader: `src/components/OfflineBibleModule.tsx`.
- Existing optional narrator: TinyVoca GGUF, 7,988,384 bytes, with F2/M2 speaker choices; generated verse audio runs in `src/workers/tinyVoca.worker.ts`.
- Existing native download manager: `BibleNeuralModelManager.kt`; supports private app storage, explicit mobile-data choice, resumable partial downloads, byte count, SHA-256 verification, activation, and deletion.
- Existing native model bridge: `BibleNeuralModelBridge.kt`; reports model status/progress and controls the Android media-session service.
- Existing device TTS bridge: `BibleTtsNativeBridge.kt`; uses Android TextToSpeech with Locale.US and remains a distinct fallback.
- Existing media-session service: `BibleNarrationMediaService.kt`.
- Android build links Sherpa-ONNX AAR v1.13.8 and builds it in CI. The reviewed Bible narration bridge does not currently call Sherpa-ONNX inference, so actual integration remains to be implemented and tested.
- Android baseline: minSdk 24, targetSdk 35, app ID `org.ecclesiaregister.app`, ABI splits arm64-v8a/armeabi-v7a/x86_64.

## 2. Provisional Architecture

1. **Narrator catalogue:** versioned metadata for each approved model/voice: ID, display label, gender presentation where appropriate, language/accent, model version, source, licence, checksum, download size, runtime, and device requirements.
2. **Narration adapter interface:** stable app-facing interface for availability, install state, preview, synthesis, stop, and cleanup. Keep device TTS, current TinyVoca, and future Sherpa-ONNX behind explicit adapters.
3. **Model asset manager:** generalize the existing verified manager only after defining multi-model file manifests; download to temporary storage, verify checksum, validate all required files, atomically activate, report actual progress, and delete safely.
4. **Sherpa-ONNX Kokoro adapter (prototype):** evaluate the official Kokoro English ONNX model and 11 speaker IDs through the pinned Android AAR. Do not add the model to production catalogue until exact asset/licence and device benchmarks pass.
5. **Playback coordinator:** serialize verse/chunk requests, handle pause/resume/stop, audio focus, app lifecycle, and safe fallback.
6. **Personal voice profile manager:** separate opt-in own-voice workflow. Local-only processing and storage by default; no upload of audio/embeddings. Keep separate from public narrator model catalogue.
7. **Bible UI:** preserve existing controls and add validated narrator choices/download/profile management without blocking reading or changing Bible data behavior.

## 3. Model Evaluation Gate

- **Kokoro:** first Android TTS prototype candidate. Apache-2.0 model card; Sherpa-ONNX documents English 11-speaker support and Android/Kotlin integration. Verify exact model package/voice licences and performance.
- **MeloTTS:** MIT repository and English accent variants; official language list does not include Twi. No first-party Android Kotlin runtime path confirmed.
- **Piper:** current OHF engine is GPL-3.0-or-later; each voice's dataset/model card has separate terms. Only specific voices with verified full provenance may be considered.
- **F5-TTS:** code MIT, official pretrained weights CC-BY-NC. Exclude those weights from general app distribution unless separately licensed weights are found.
- **OpenVoice:** MIT V1/V2 with documented multilingual voice cloning, but no validated Android offline runtime. Research only for own-voice feasibility until proven.
- Keep TinyVoca as the existing compact neural option during comparison. Device TTS remains permanent no-download fallback.

## 4. Delivery Slices

### Slice A — Repository audit and evidence (current)
- Trace current Bible Listen through UI, Web Worker, Kotlin bridge, model manager, path handler, and media service.
- Identify current model files, runtime, download source, checksums, and tests.
- Record Android baseline and inspect Sherpa AAR availability.
- Review candidate code, model, and voice licences and Android runtime evidence.
- Produce a candidate comparison and go/no-go recommendation. Physical-device benchmarks and final model selection remain open.

### Slice B — Stable narrator abstraction and fallback
- Define adapter contracts and test default selection/fallback before introducing another model.
- Keep existing TinyVoca and device TTS routes working.
- No model-specific UI should be advertised until the model can actually install and play.

### Slice C — Downloadable narrator catalogue
- Prototype Kokoro/Sherpa-ONNX with a pinned exact package.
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

## 5. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Kokoro package is too large or slow for phone | Measure exact package and target-device memory/latency before catalogue release |
| Model code licence differs from model/voice licence | Audit every distributed asset independently |
| Existing TinyVoca regression | Preserve adapter and existing model until replacement passes tests |
| Voice cloning needs cloud service | No upload without a separate explicit opt-in; prefer local-only |
| Twi coverage absent | Do not advertise Twi until model and native-speaker review pass |
| Media service regression | Keep media-session calls separate from device TTS; test background/foreground behavior |
| Existing data/signing compatibility breaks | No schema/application identity/signing changes without necessity and review |

## 6. Release Boundaries

- Work only on `feature/spec-kit-ai-bible-narration`.
- Do not merge to `main`, deploy, publish a public release, or distribute a signed release APK without explicit approval.
- CI success does not replace physical-device audio testing.
