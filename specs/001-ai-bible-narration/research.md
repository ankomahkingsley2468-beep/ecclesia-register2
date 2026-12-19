# AI Narrator Model Research

**Research status:** Official-source desk review completed for five TTS candidates and a separate voice-cloning candidate. No model has passed target-phone listening/performance testing, and no model has been selected for production packaging.

## Existing Ecclesia implementation audit

- Bible UI: `src/components/OfflineBibleModule.tsx`.
- Current optional narrator is TinyVoca GGUF, 7,988,384 bytes, with F2/M2 speaker IDs; `src/workers/tinyVoca.worker.ts` generates verse audio.
- Android `BibleNeuralModelManager` handles app-private storage, Wi-Fi/mobile-data consent, resumable partial downloads, SHA-256 validation, activation, and deletion.
- `BibleNeuralModelBridge` exposes model install/status and controls the Android media-session service. `BibleTtsNativeBridge` provides Android TextToSpeech using US English.
- Device TTS remains a distinct fallback.
- `android/app/build.gradle.kts` links Sherpa-ONNX AAR v1.13.8. Its pinned C API header contains Kokoro, Kitten, and Supertonic TTS model configurations. The current Bible narration bridge does not yet call Sherpa inference.
- Existing model installer and bridge are hard-coded to TinyVoca. UI has one model card, not a multi-model catalogue.
- Android baseline: minSdk 24, targetSdk 35, ABI splits arm64-v8a, armeabi-v7a, x86_64; applicationId remains `org.ecclesiaregister.app`.

## Five TTS candidates

### 1. KittenTTS Nano 0.8 INT8 — best first mobile-size prototype
- Model card: https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8
- Official project: https://github.com/KittenML/KittenTTS
- Approximately 25 MB, 15M parameters, ONNX, Apache-2.0 model card.
- Eight built-in voices: Bella, Jasper, Luna, Bruno, Rosie, Hugo, Kiki, Leo. Official voice documentation labels four female and four male voice IDs.
- Sherpa-ONNX documents Kitten Nano model support and Android TTS engine builds for its Kitten family; the pinned v1.13.8 C API header includes Kitten configuration.
- Strong candidate for a small optional download and male/female voice selection. Must still validate exact package/checksum, Sherpa Kotlin API, and output quality on the target phone.

### 2. Kokoro v0.19 — quality-focused comparison candidate
- Model card: https://huggingface.co/hexgrad/Kokoro-82M
- Sherpa model docs: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kokoro-en-v0_19.html
- Apache-2.0 model card; English-only model with 11 voices (5 American female, 2 American male, 2 British female, 2 British male).
- Official sherpa documentation lists a 330 MB FP32 ONNX model and about 686 MB total extracted directory contents including phonemizer data. This is substantially larger than Kitten Nano. Do not advertise the smaller community-quantized variants as official or package them without separate provenance and licence verification.
- Sherpa-ONNX documents Android APKs and Kotlin/Java APIs; pinned v1.13.8 C API header includes Kokoro.
- Use as the quality comparator if the storage/performance trade-off is acceptable.

### 3. Supertonic 3 INT8 — multilingual comparison candidate with maintenance caveat
- Model card: https://huggingface.co/Supertone/supertonic-3
- Sherpa model docs: https://k2-fsa.github.io/sherpa/onnx/tts/all/English/supertonic-3-en.html
- Sherpa docs describe 31 languages and 10 speakers; the official sherpa package is an INT8 model and Android builds are listed.
- Model card identifies OpenRAIL licence; review the exact terms and notices before distribution.
- The original open-source Supertonic repository was archived in September 2026 and its maintainers announced no further development/support. This is a maintenance risk.
- The documented 31 languages do not include Akan/Twi. Keep as a lower-priority comparison, not a production selection.

### 4. Piper VITS voices — broad voice catalogue candidate, per-voice licensing required
- Current upstream: https://github.com/OHF-Voice/piper1-gpl
- Engine is GPL-3.0-or-later. Each voice has its own MODEL_CARD and dataset-derived licence/provenance; engine licence does not grant rights to all voices.
- Some English voices have permissive/public-domain training chains, but each exact model and its full training chain must be checked and its MODEL_CARD retained.
- Sherpa-ONNX supports many Piper VITS voice models and Android engine builds.
- Consider only individual voices that pass exact provenance/licence review.

### 5. MeloTTS — multi-accent quality comparison candidate
- Upstream: https://github.com/myshell-ai/MeloTTS
- Repository is MIT and lists English US/UK/Indian/Australian variants plus several other languages; it reports CPU real-time inference.
- No Akan/Twi support is listed. The official project is Python/PyTorch-oriented; a supported Android Kotlin integration path has not been established in this repository.
- Keep for quality comparison only unless a maintained, licence-compatible Android runtime path is demonstrated.

## Separate voice-cloning candidate

### OpenVoice — research-only own-voice candidate
- Upstream: https://github.com/myshell-ai/OpenVoice
- Official project describes reference-based tone-colour cloning; V1/V2 are MIT according to the project.
- V2 native language support lists English, Spanish, French, Chinese, Japanese, and Korean, not Akan/Twi.
- It depends on a base speech-generation pipeline; no validated on-device Android implementation has been established here.
- Evaluate only for the user's own voice, local-only processing and storage. No upload by default.

### Excluded candidate: F5-TTS official pretrained weights
- Upstream: https://github.com/SWivid/F5-TTS
- Code is MIT, but official pretrained weights are CC-BY-NC due to training data.
- Exclude those weights from general app distribution unless separately licensed compatible weights are identified.

## Current recommendation

1. Start the Android prototype comparison with **KittenTTS Nano 0.8 INT8** (small, Apache-2.0 model card, eight male/female voices, Sherpa Android support).
2. Compare it with **Kokoro v0.19** for naturalness and biblical pronunciation, accepting that the official FP32 model package is much larger.
3. Include **Supertonic 3** only as a lower-priority comparison because its upstream is archived and its model has OpenRAIL terms.
4. Keep **Piper** conditional on per-voice licensing and **MeloTTS** conditional on a verified Android runtime.
5. Keep current TinyVoca and device TTS until a new model passes regression and phone testing.
6. Keep **OpenVoice** separate for own-voice feasibility; do not ship F5-TTS official base weights.
7. Do not advertise Twi for any candidate until a suitable model and native-speaker review pass.

## Outstanding evidence gates

- Pin exact Kitten Nano and Kokoro archives; record source revision, exact file inventory, model/voice licences, download size, and SHA-256.
- Verify Sherpa-ONNX v1.13.8 Kotlin API compatibility with the exact model packages.
- Benchmark both candidates on a physical ARM64 Android phone: cold start, first-audio delay, real-time factor, peak RAM, installed storage, thermal/battery impact, and playback continuity.
- Compare naturalness, biblical names, numbers, verse references, punctuation, and chapter transitions through human listening.
- Determine whether OpenVoice can run locally on target hardware without unacceptable memory, latency, or battery cost.
- Do not claim Twi support without a suitable model and native-speaker review.
