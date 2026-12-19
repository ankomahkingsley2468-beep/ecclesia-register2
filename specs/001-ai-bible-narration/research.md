# AI Narrator Model Research

**Research status:** Official-source desk review completed for the initial shortlist. No model has yet passed target-phone performance testing, and no model has been selected for production packaging.

## Existing Ecclesia implementation audit

- Bible UI: `src/components/OfflineBibleModule.tsx`.
- The current UI already offers an optional offline English narrator model with two speaker IDs labelled F2 and M2.
- Current model is TinyVoca GGUF, 7,988,384 bytes, SHA-256 pinned in `BibleNeuralModelCatalog.kt`; the browser worker `src/workers/tinyVoca.worker.ts` loads `/models/tiny-voca-js.gguf` and generates verse audio.
- Android's `BibleNeuralModelManager` handles app-private storage, Wi-Fi/mobile-data consent, resumable partial downloads, SHA-256 validation, atomic installation, and deletion.
- `BibleNeuralModelBridge` exposes model install/status and starts the Android media-session service. `BibleTtsNativeBridge` provides Android TextToSpeech using US English.
- The device TTS path remains a distinct fallback. Its native bridge explicitly depends on the device's installed TTS voices.
- `android/app/build.gradle.kts` links a pinned Sherpa-ONNX AAR; the Android build workflow builds it. In the inspected narration bridge/service files, there is no demonstrated call to Sherpa-ONNX inference yet. Treat the AAR as available infrastructure, not proof that Sherpa already runs the current narrator.
- Existing model installer and bridge are hard-coded to one TinyVoca model. The UI has one model card, not a multi-model catalogue.
- App target: Android minSdk 24, targetSdk 35, ABI splits arm64-v8a, armeabi-v7a, x86_64; applicationId remains `org.ecclesiaregister.app`.

## Candidate review (official sources)

### 1. Kokoro — strongest first TTS prototype candidate
- Model card: https://huggingface.co/hexgrad/Kokoro-82M
- Upstream: https://github.com/hexgrad/kokoro
- The Kokoro-82M model card identifies Apache-2.0 weights and English support.
- sherpa-onnx documents an offline Kokoro English model with 11 speakers: five American female, two American male, two British female, and two British male. It provides Kotlin/Java APIs and Android APK examples, including ARM64.
- This is the clearest path to a natural-voice catalogue using the AAR already referenced in the Android build.
- Must still pin a specific compatible model package and verify every included voice asset's provenance/licence, archive checksum, size, peak RAM, latency, and sound quality on the target phone.
- Twi is not supported by the documented English model.

### 2. MeloTTS — multilingual TTS research candidate
- Upstream: https://github.com/myshell-ai/MeloTTS
- Repository states MIT licence and lists English (American, British, Indian, Australian), Spanish, French, Chinese, Japanese, and Korean. It documents CPU real-time inference.
- No Akan/Twi support is listed. Its official project is Python/PyTorch-oriented; no verified first-party Android Kotlin deployment path was established in this review.
- Keep as a quality/comparison candidate, not the first Android integration choice.

### 3. Piper (current OHF-Voice project) — lightweight candidate with licensing complexity
- Upstream: https://github.com/OHF-Voice/piper1-gpl
- Engine code is GPL-3.0-or-later. Voice models have separate dataset-derived terms; each voice's MODEL_CARD must be retained. The project warns that many popular voices inherit restrictive training-dataset terms.
- Some English voices are listed as permissive/public-domain in the current commercial-use guide, but the exact chosen voice and full training chain must be checked.
- Do not select or distribute an arbitrary Piper voice just because the engine is open source.

### 4. F5-TTS — not eligible for the distributable app with current base weights
- Upstream: https://github.com/SWivid/F5-TTS
- Code is MIT, but the official project says its pretrained base models are CC-BY-NC because of training data.
- The non-commercial model-weight terms conflict with the planned general app distribution. Exclude the official pretrained weights from the production catalogue unless a separately licensed compatible model is identified and reviewed.
- The project is not a demonstrated lightweight Android on-device deployment.

### 5. OpenVoice — promising own-voice research project, not yet Android-ready
- Upstream: https://github.com/myshell-ai/OpenVoice
- Official project describes reference-based tone-colour cloning; V1/V2 code and models are MIT according to the project.
- OpenVoice V2's documented native language support includes English, Spanish, French, Chinese, Japanese, and Korean, not Akan/Twi.
- It is a voice-cloning/conversion stack that depends on a base speech-generation pipeline; no validated on-device Android implementation was established here.
- Keep as the leading research candidate for own-voice feasibility, not an approved mobile implementation. Do not upload a user's sample to a remote service.

## Runtime evidence: Sherpa-ONNX
- Official model docs: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kokoro-en-v0_19.html
- Android TTS engine catalogue: https://k2-fsa.github.io/sherpa/onnx/tts/apk-engine.html
- Official examples document Kokoro v0.19, Android ABIs, 11 English speakers and Kotlin/Java integration.
- This materially reduces integration risk versus porting MeloTTS/F5-TTS to Android, but does not prove performance in Ecclesia's existing WebView architecture.
- Verify whether the existing AAR version v1.13.8 exposes the exact Kotlin API required by the selected model package before coding the bridge.

## Current recommendation (provisional, evidence-based)

1. Prototype Kokoro English through the existing Sherpa-ONNX AAR as the first multi-speaker offline TTS candidate.
2. Keep the current TinyVoca 7.99 MB option as the existing compact fallback until comparative testing shows whether it should remain available.
3. Keep Android device TTS as the permanent no-download fallback.
4. Evaluate OpenVoice separately for own-voice profile feasibility. Do not combine cloning into the ordinary TTS download flow.
5. Do not ship F5-TTS official base weights under their current CC-BY-NC terms.
6. Treat Piper as a per-voice licensing review, not a simple all-clear.
7. Do not promise Twi narration for any of these candidates until an appropriate Twi model/voice and native-speaker review are available.

## Outstanding evidence gates

- Obtain exact archive sizes and SHA-256 values for the chosen Sherpa Kokoro package.
- Verify model/voice files and all licence notices for the exact pinned version.
- Benchmark on a physical ARM64 Android phone with the same public-domain KJV sample passage set.
- Measure cold start, first-audio delay, real-time factor, peak RAM, installed storage, battery/thermal behavior, and playback continuity.
- Compare perceived naturalness and biblical-name pronunciation with human listening review.
- Determine whether OpenVoice can run locally on the target device without unacceptable memory, latency, or battery cost.
- Do not claim Twi support without a model and language review.
