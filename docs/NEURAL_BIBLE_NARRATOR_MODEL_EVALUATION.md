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


## Upstream Android integration findings

The official sherpa-onnx repository currently provides:

- Kotlin model configuration types and an `OfflineTts` class in `android/SherpaOnnxTts`; its file-based constructor accepts model paths, and its generation API returns PCM samples plus a sample rate.
- A maintained Android TTS-engine example under `android/SherpaOnnxTtsEngine`, including a service that streams generated PCM through Android's TTS synthesis callback.
- An AAR build recipe under `android/SherpaOnnxAar/README.md`. The documented recipe extracts the native Android release archive and copies native libraries for arm64-v8a, armeabi-v7a, x86, and x86_64 before assembling the AAR.
- The example TTS app uses the Piper phonemizer dependency for models that require text phonemization. This is a separate dependency and needs its own licence/provenance review.

Upstream source references:
- https://github.com/k2-fsa/sherpa-onnx/blob/master/android/SherpaOnnxTts/app/src/main/java/com/k2fsa/sherpa/onnx/Tts.kt
- https://github.com/k2-fsa/sherpa-onnx/blob/master/android/SherpaOnnxTtsEngine/app/src/main/java/com/k2fsa/sherpa/onnx/tts/engine/TtsService.kt
- https://github.com/k2-fsa/sherpa-onnx/blob/master/android/SherpaOnnxAar/README.md

### Integration choice for Ecclesia

Do not copy the upstream demo Activity or install a second system-wide Android TTS engine. Integrate the runtime behind an Ecclesia-owned Kotlin interface and invoke it only for Bible playback. Generate audio off the UI thread and stream bounded PCM chunks to an app-owned player. Keep the existing device-TTS bridge as a fallback.

The upstream AAR is built from a release archive rather than consumed through a verified Maven coordinate in the documented recipe. Therefore, before changing app Gradle dependencies, pin one exact upstream release archive, verify its SHA-256 and licence notices, confirm the three ABI filters already used by Ecclesia are present, and test that its native libraries coexist with the existing Whisper CMake build. The x86 library is not required by Ecclesia's current ABI filters; arm64-v8a, armeabi-v7a, and x86_64 are required.

This avoids adding an unverified Maven coordinate or accidentally replacing the existing Whisper native build.

## Pinned Android runtime candidate

The upstream release metadata and tagged source were checked on 17 December 2026. Pin the first Android runtime build to **sherpa-onnx v1.13.8**; do not use a floating branch or version.

- Release tag: `v1.13.8`
- Android native archive: [sherpa-onnx-v1.13.8-android.tar.bz2](https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-android.tar.bz2)
- Published archive size: `46,093,321` bytes
- Release asset SHA-256: `2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44`
- Upstream runtime source licence: Apache-2.0 at the pinned tag. Preserve its licence and applicable NOTICE/third-party notices when packaging.
- The pinned AAR project contains the Kotlin/Java wrapper sources, including `Tts.kt`, as well as native JNI library slots. Its tagged build recipe downloads the Android archive, copies the native libraries, and builds `sherpa_onnx-release.aar`.
- The upstream AAR project and release archive expose `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64`. Ecclesia must at minimum verify its three currently configured ABIs: `arm64-v8a`, `armeabi-v7a`, and `x86_64`.

A reproducible build helper is provided at `scripts/build-sherpa-onnx-android-aar.sh`. It verifies the release archive digest before extraction, checks ABI directories, and builds the AAR from the pinned upstream tag. This is a build-time dependency only: it does not yet add the AAR to the app, download a voice model, or enable neural playback.

### Remaining gates before app integration

1. Run the helper in CI and inspect the generated AAR contents for all three Ecclesia ABIs and the expected JNI/Kotlin classes.
2. Add the AAR as a local dependency only after that inspection passes; confirm no duplicate/conflicting native libraries with the existing Whisper CMake output.
3. Select a specific English voice/model only after model-weight, voice, tokenizer/phonemizer and NOTICE licences are separately verified. Runtime Apache-2.0 does not grant model rights.
4. Implement and test the neural engine behind a separate interface; preserve Android system TTS as fallback.


## Verified CI artifact inspection — 17 December 2026

GitHub Actions run #173 completed successfully for all three jobs (web/backend, Android debug build, and sherpa-onnx AAR validation). The workflow now retains a seven-day inspection artifact.

- Artifact: `sherpa-onnx-android-v1.13.8-validated`
- GitHub artifact ID: `17094986174`
- Artifact ZIP size: `49,866,702` bytes
- AAR size: `50,129,134` bytes
- AAR SHA-256: `633c24321e06b1fe79feafa03ea16cbc0f8a286641e2da3559bac91bdb13bd96`
- Included upstream licence: `sherpa-onnx-v1.13.8-LICENSE.txt` (Apache-2.0 text)
- AAR manifest minimum SDK: 21; Ecclesia minSdk remains 24.
- Kotlin wrapper inspection confirms `OfflineTts`, `OfflineTtsConfig`, `OfflineTtsModelConfig`, `GeneratedAudio`, and the expected model-family configuration classes.
- Native libraries are present for arm64-v8a, armeabi-v7a, x86, and x86_64. The three ABIs currently configured by Ecclesia are present.
- The AAR contains sherpa's own generic Whisper model configuration classes, but its native library list does not contain `libwhisper_jni.so`; Ecclesia's existing Whisper JNI library remains a separate CMake output. This is not evidence of an actual native-library collision.

The AAR is verified as a build artifact, not yet integrated into the application. Its approximately 50 MB size means the resulting APK size impact must be measured before enabling it by default.

## Small-model candidate review

The official sherpa-onnx documentation lists `kitten-nano-en-v0_1-fp16` as an English-only model with eight speaker IDs and a 24 kHz output rate. Its Kotlin example uses the `OfflineTts` API verified in the AAR. The upstream KittenML model card identifies the underlying nano 0.1 model as Apache-2.0 and describes it as a developer preview with a 23.8 MB ONNX file.

This is a promising low-storage test candidate, not yet the selected production voice. Before adding it to the app's model catalogue, independently verify the exact sherpa release archive's SHA-256, all bundled files and their individual licences (including any phonemizer data), exact model-to-archive provenance, and voice redistribution terms. Then benchmark intelligibility, pronunciation, naturalness, memory and synthesis speed on a representative physical Android phone. Do not treat the model-card licence as automatically covering every file in a sherpa archive.

Official references:
- https://k2-fsa.github.io/sherpa/onnx/tts/kitten
- https://k2-fsa.github.io/sherpa/onnx/tts/all/English/kitten-nano-en-v0_1.html
- https://huggingface.co/KittenML/kitten-tts-nano-0.1

## Updated implementation gate

The runtime AAR build and inspection gate is complete. The next gate is to make the AAR available reproducibly to the Android build without committing a 50 MB binary, then compile the app against it in CI. This must preserve the existing ABI filters and Whisper CMake output. Neural model installation and playback remain disabled until the separate model/phonemizer licensing and physical-device performance gates pass.


## Model archive provenance and licence gate — 17 December 2026

The official sherpa-onnx release API was checked for the exact Kitten Nano 0.1 archive:

- Asset: `kitten-nano-en-v0_1-fp16.tar.bz2`
- Release tag: `tts-models`
- Published archive size: `26,855,312` bytes
- Published SHA-256: `f35dac93754fe2ac97c66e1f468311d0d2130f7f0f5a89bfa1197e09a0cbdec5`
- Official model documentation says the archive is used with `model.fp16.onnx`, `voices.bin`, `tokens.txt`, and an `espeak-ng-data` directory. The official Kotlin example configures all four paths and generates audio with `OfflineTts` / `GenerationConfig`.
- The official sherpa model page states this conversion is from KittenML's nano 0.1 model and provides eight speaker IDs (four male, four female).

The upstream eSpeak-NG repository's `COPYING` file contains the GNU GPL version 3 text. The Kitten model card is marked Apache-2.0, but that does not establish the licence of the eSpeak-NG data bundled in the sherpa archive, nor the licence of every other file in that archive. The exact archive has not yet been unpacked and inventoried in this workflow, so the precise data-file provenance and redistribution terms remain unverified.

**Decision: do not publish this model as an in-app downloadable option yet.** Before implementing its archive installer or adding a catalogue manifest, inventory every archive member, identify which eSpeak-NG data files are included, confirm the relevant notices and redistribution/source obligations, and review compatibility with Ecclesia's distribution/licensing approach. The model archive hash is now pinned for reproducibility, but a checksum alone is not licence clearance.

The runtime AAR is now a required local Android dependency generated by the pinned helper during CI. CI run #176 successfully built the Android debug APK with this dependency. This validates compilation/linking only; it does not enable neural playback or establish that the APK has acceptable size/performance. Keep the current Android system-TTS fallback available until a separately licensed model bundle is approved and physical-device tests pass.

Official references:
- https://api.github.com/repos/k2-fsa/sherpa-onnx/releases/tags/tts-models
- https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kitten.html
- https://github.com/k2-fsa/sherpa-onnx/blob/v1.13.8/kotlin-api-examples/test_tts.kt
- https://github.com/espeak-ng/espeak-ng/blob/master/COPYING


## Actual Kitten Nano archive inventory — 17 December 2026

GitHub Actions run #184 successfully downloaded and checksum-verified the exact upstream archive and published the inventory evidence as artifact `kitten-nano-model-archive-audit` (artifact ID `17100822003`). The archive is 26,855,312 bytes and its actual SHA-256 exactly matches the upstream release digest:

`f35dac93754fe2ac97c66e1f468311d0d2130f7f0f5a89bfa1197e09a0cbdec5`

The archive contains the expected model components:

- `model.fp16.onnx`
- `voices.bin`
- `tokens.txt`
- `espeak-ng-data/`
- One top-level `LICENSE` and one `README.md`

The inventory found **355 files** under `espeak-ng-data/`. The archive contains no separate eSpeak-NG COPYING/LICENSE/NOTICE file in that directory; the only detected licence file is the top-level Apache-2.0 text. The eSpeak-NG upstream project explicitly states that eSpeak NG is GPL version 3 or later. The archive's top-level Apache licence must not be assumed to relicense the separately sourced eSpeak-NG phonemizer data.

**Current decision: Kitten Nano archive is not approved for redistribution or inclusion as a single download.** The checksum and contents are verified, but the phonemizer data licensing/provenance and required notices/source obligations are not cleared. Do not strip the phonemizer data and then claim the model will work: the official Kitten configuration expects an eSpeak-NG data directory. Do not add this archive to the app's model catalogue yet.

Next investigation: identify a compatible, properly licensed phonemizer/data distribution or another small English neural TTS model whose complete runtime dependency closure has clear redistribution terms. Any alternative must be assessed for Android integration, model size, voice quality, pronunciation and offline operation. Keep system TTS as the working fallback during this investigation.

Audit evidence: GitHub Actions run #184, artifact `kitten-nano-model-archive-audit`. The audit script is `scripts/audit-kitten-nano-archive.sh` and verifies the published digest before extracting and inventorying the archive. The audit is technical evidence, not a legal opinion.



## Alternative compact English model investigation — tiny-voca — 17 December 2026

A promising alternative to the Kitten Nano archive is **tiny-voca** by n4ze3m. It is a small English-only neural TTS model with two fixed American-English voices (F2/M2), 24 kHz mono output and 4.54 million parameters. The published ONNX model is 21.4 MB; a separate plain-JavaScript implementation packs an 8 MB quantized GGUF file together with its phonemizer data. The model and code are stated to be Apache-2.0. The model author describes the voice as clear but somewhat synthetic, with limitations for foreign names, unusual spellings and streaming.

The important technical advantage is that the author provides a **plain JavaScript phonemizer and inference implementation** for WebView/browser use, without requiring Python, ONNX Runtime, WebAssembly or npm packages. The repository documents parity against 13,973 Python phonemizer test vectors. This could fit Ecclesia's existing React/WebView architecture. However, published speed measurements are from Apple M5 / desktop-class hardware and must not be extrapolated to Android phones.

The published model card says the phonemizer data includes files derived from CMU Pronouncing Dictionary and Wikipedia Homograph Data, with separate licence files named `LICENSE.cmudict` and `LICENSE.homograph-data`. The dizione source project itself declares Apache-2.0, but that alone does not clear the separately derived data. Before redistribution, inspect the exact model/phonemizer package and both included data licences, preserve all required notices, and confirm the terms for the GGUF-packed copy and JavaScript port.

### Integration implications

- tiny-voca is **not** a sherpa-onnx `OfflineTts` model family. The current Sherpa AAR cannot simply load its GGUF/ONNX weights through the existing `OfflineTts` API.
- Possible integration paths to prototype are (A) the author's plain-JavaScript GGUF inference in a Web Worker inside the existing WebView, or (B) the Android LiteRT/TFLite conversion with a native Kotlin bridge and a compatible phonemizer frontend.
- The LiteRT community conversion documents three CPU model variants and Android phone tests, but explicitly says the phonemizer is not included. The phonemizer still needs to be ported or connected, and GPU execution was not successful in the cited tests; CPU should be the initial target.
- The JavaScript path may avoid adding another native inference runtime, but its memory and speed on a mid-range Android device are unknown. The native LiteRT path may perform better but adds another Android dependency and bridge.
- Neither path has been integrated into Ecclesia or tested on the target physical device.

### Current assessment

**tiny-voca is a stronger licensing/architecture candidate for the next prototype, but it is not yet approved for production distribution.** It appears to avoid the unresolved eSpeak-NG data bundle used by the Kitten Nano sherpa archive, but its CMUdict and homograph data licences still require direct package inspection. It is English-only, has two fixed voices, no voice cloning and no built-in streaming. We must audition both voices and test Bible passages, scripture names, numbers, punctuation, memory, thermal/battery behaviour and continuous-chapter playback on Android before selecting it.

Keep the existing Android system TTS as the reliable fallback. Do not add tiny-voca to the production model catalogue or ship any of its weights until the full archive, model, phonemizer data, code and notices have been checked and a physical-device prototype passes.

References:
- https://huggingface.co/n4ze3m/tiny-voca
- https://github.com/n4ze3m/tiny-voca/tree/main/js
- https://github.com/n4ze3m/dizione
- https://huggingface.co/litert-community/tiny-voca


## Phase 1 progress register — Step 1 of 7 completed — 17 December 2026

**Step 1: Audit candidate neural voice models and their licences — COMPLETE (research and screening).**

The audit screened the following routes:

1. **Kitten Nano through sherpa-onnx:** not cleared for redistribution as the supplied archive. The exact archive and SHA-256 were verified by CI run #184, but its 355-file `espeak-ng-data/` directory has no separate eSpeak-NG licence/notice in the archive. The upstream eSpeak-NG project is GPL-3.0-or-later. The model's Apache-2.0 label does not independently settle the bundled phonemizer-data terms. Do not ship this archive as-is.
2. **tiny-voca:** strongest compact English prototype candidate found. Its published model card identifies Apache-2.0 weights/code, two fixed American-English voices (F2/M2), 24 kHz output, and a 21.4 MB ONNX model. The phonemizer folder has separate CMUdict and homograph-data licence files; available published licence references identify CMUdict's two-clause BSD-style terms and the homograph-data file as Apache-2.0. However, the exact model/phonemizer package could not be independently downloaded and hashed in this audit, and the model-hosted file repository presents an access/consent gate. Therefore, **do not yet redistribute or catalogue its weights/data**. It is a prototype candidate only, pending exact package and notice verification in Step 2.
3. **Kokoro / Piper-family English models:** viable broader alternatives, but model-specific weights, voice, phonemizer and dataset terms must be checked separately. The Apache-2.0 Sherpa runtime does not grant rights to any model package. No specific model/voice bundle was cleared in this step.

**Technical suitability findings:** tiny-voca is small and has a WebView-compatible JavaScript route, but it is English-only, has two fixed voices, may sound synthetic, has known pronunciation limitations for unusual names/numbers, and does not stream. The Sherpa runtime v1.13.8 AAR is validated and builds with the app, but no neural voice model has been selected or integrated. The existing Android system TTS remains the working fallback; Whisper STT remains untouched.

**Decision at the end of Step 1:** the market/repository screening and risk assessment are complete. No neural model is approved for production download or redistribution yet. Carry tiny-voca forward as the first prototype candidate, with exact package/licence verification and Android quality/performance tests as mandatory gates in Step 2. If that candidate fails, compare a specific Piper/Kokoro alternative using the same complete-dependency licence checklist.

**CI checkpoint:** run #186 completed successfully; all four jobs passed: Android debug build, web/backend checks, Sherpa-ONNX AAR validation, and Kitten Nano archive audit. This validates the build/audit workflow, not neural narration functionality.

**Next:** Phase 1, Step 2 — select and validate the best suitable voice model. No model download, production catalogue entry, neural playback activation, merge to `main`, or APK release is authorised by this research completion.

## Phase 1 progress register — Step 2 started — 17 December 2026

**Step 2: Select and validate the best suitable neural voice model — IN PROGRESS.**

### Candidate comparison and current selection

The current evidence supports taking **tiny-voca (F2 and M2) forward as the first Ecclesia prototype candidate**, rather than approving it as the production narrator today.

- The upstream model card identifies 4,537,291 parameters, 24 kHz mono output, two American-English voices (F2/M2), and an ONNX model of 21.4 MB. The ONNX graph expects phoneme IDs and stress values; the dizione phonemizer is a separate front-end dependency.
- The model card reports that the ONNX graph can run with onnxruntime-web/WebAssembly and limits one inference call to 512 tokens / approximately 32 seconds. Longer passages must be sentence-split and queued. This is a plausible WebView prototype route, but not yet measured in Ecclesia.
- The published 20 November 2026 leaderboard snapshot places F2 and M2 among the higher-ranked small English models. These are upstream-published benchmark results, not an independent Ecclesia listening test. The author also lists synthetic-sounding prosody, English-only support, mispronunciation of unfamiliar names/abbreviations, and no streaming as limitations.
- The LiteRT community conversion is approximately 22–23 MB, but its own documentation says the phonemizer remains external. It does not remove the need to integrate and license-check dizione.
- Kokoro offers a stronger quality-first comparison candidate and has official sherpa-onnx Android API/demo support, but a third-party Android implementation reports a much larger approximately 333.7 MiB download and 382.6 MiB installed footprint for its multilingual package. Its exact model/voice bundle and complete licences must be independently pinned before it can be considered. The sherpa runtime licence does not clear Kokoro weights or voices.

### Licensing and provenance checkpoint

The tiny-voca model card states Apache-2.0 for model weights and code and explicitly identifies separate licence files for the phonemizer data: CMU Pronouncing Dictionary and Wikipedia homograph data. A public third-party model-licence inventory independently records the CMUdict BSD-style notice and Apache-2.0 homograph-data notice. This is encouraging, but it is **not a substitute for inspecting and preserving the exact files from the pinned downloadable package**. The upstream Hugging Face repository currently exposes the model files, but direct retrieval of the two nested licence files was not available to this audit. Therefore, redistribution remains blocked until the exact package and notices are downloaded, hashed, inspected, and stored in the provenance record.

Known upstream ONNX model SHA-256 reported by the model card:
fe6d918791a15b82e37465981d7f27a070e46b46635e5a3482fc8dff87a1ae46

This is a published digest, not yet an Ecclesia-verified download. Do not add it to a production catalogue until Ecclesia independently downloads the exact immutable revision and verifies the digest and all companion files.

### Prototype decision

1. Carry tiny-voca forward as the **first prototype candidate**, with its WebView/JavaScript phonemizer and ONNX Runtime Web route as the initial architecture to evaluate. Do not vendor upstream files or model weights yet.
2. Keep Kokoro as a quality comparison candidate only if its exact voice/model licence and storage cost can be cleared.
3. Do not use the Sherpa OfflineTts API to load tiny-voca: it is not a supported Sherpa model family.
4. Keep Android system TTS as the live fallback. Keep Whisper STT untouched.

### Validation gates before Step 2 can be marked complete

- Obtain and pin an immutable model revision; independently download and SHA-256 verify the ONNX model, config and every required phonemizer data file.
- Inspect the actual CMUdict and homograph-data licence texts, record attribution/notices and confirm the complete package can be redistributed under the project's intended distribution.
- Run the upstream JavaScript phonemizer's published tests and verify sentence/token limits, stress IDs, punctuation, number reading, and safe handling of empty/non-English text.
- Prototype inference in a worker, with sentence-sized bounded audio buffers and ordered playback; confirm no UI blocking and no unbounded chapter-audio memory allocation.
- Test a fixed Bible passage set covering names, places, numbers, verse references and punctuation; compare F2 and M2 for intelligibility and listening quality.
- Benchmark on the actual target Android phone for cold start, first-audio latency, real-time factor, peak memory, heat, battery and continuous chapter playback, including interruption/recovery.
- Confirm the neural feature remains optional and the existing system-TTS fallback works when model files are absent or corrupt.

**Step 2 status:** candidate selected for controlled prototyping, but validation is not complete. No neural model has been installed into Ecclesia, no neural playback is enabled, and no physical-device performance result is claimed. Proceed with the prototype only after the package/licence gate is satisfied.


## Step 2 validation update — JavaScript prototype route review — 17 December 2026

### New upstream implementation evidence

A review of the publisher's public `n4ze3m/tiny-voca` and `n4ze3m/dizione` source repositories identifies a potentially better fit for Ecclesia's existing WebView than adding the Python phonemizer or routing this model through Sherpa:

- The publisher maintains an experimental plain-JavaScript implementation. Its README describes a standalone GGUF model file, a JavaScript phonemizer port, no npm packages, no ONNX Runtime, no WebAssembly and no Pyodide. It is designed to run in a browser.
- The publisher's README says its JavaScript test suite compares its phonemizer against Python dizione and reports 0 differences across 13,973 test vectors. This is an upstream-reported result, not a test run by Ecclesia.
- The JavaScript implementation is sentence-based, not streaming. It has a sentence-splitting/queueing helper. This aligns with bounded sequential playback, but the complete chapter-audio handling must be adapted and tested rather than copying the sample's whole-output buffer strategy.
- The publisher reports approximately 25 MB resident model data and 21 MB phonemizer data after load. Its Node benchmark reports peak memory of 238 MB on an Apple M5; that is not an Android benchmark and must not be used as a target-device estimate.
- The Python `dizione` project is marked Apache-2.0 and its README says the built data includes CMUdict and Wikipedia Homograph Data licence files. It requires Python and NumPy, so it is not the preferred in-app route if the JavaScript port proves suitable.

### Updated technical direction

For the controlled prototype, evaluate the publisher's plain-JavaScript/GGUF route first, inside an isolated WebView test harness and a worker where supported. Do not use Sherpa's `OfflineTts` API for tiny-voca. Keep the existing Android system TTS as fallback and do not alter the Whisper bridge.

### Remaining hard gates

1. Pin the exact tiny-voca and JavaScript source revisions used by the prototype; do not depend on a moving `main` branch at runtime.
2. Obtain the exact official model bundle and all embedded/companion notices. The official model card identifies separate CMUdict and homograph-data notices, and a third-party mirror describes them as Carnegie Mellon University's notice and Apache-2.0 respectively. This is useful corroboration but does not replace direct inspection and hashing of the exact official files.
3. Confirm whether the publisher's packed GGUF includes all phonemizer data and notices; if it does not, package the required data and notices separately.
4. Review the JavaScript source and all included data provenance before copying any upstream files into Ecclesia. Preserve required notices and attribution.
5. Build an isolated browser/WebView harness and run upstream vector tests plus Ecclesia-specific Bible text cases. Then benchmark on the target Android phone for startup, latency, CPU, peak memory, heat, battery and long-chapter stability.
6. Keep the feature optional and preserve the current system-TTS fallback for missing, failed or removed model data.

**Decision:** the plain-JavaScript route is now the preferred prototype architecture to investigate, not a production approval. No model bundle has been downloaded into Ecclesia, no neural playback is integrated, and Step 2 remains IN PROGRESS pending immutable source/model pinning, exact notice inspection, prototype tests and target-device measurements.


## Step 2 follow-up — immutable upstream source pin and licence boundary — 17 December 2026

### Source revisions inspected

The current upstream default-branch heads were resolved to immutable commits for repeatable review:

- tiny-voca source: `n4ze3m/tiny-voca@8ecb8f250ef9a7fea00a885662b80053e9de81ed`.
- dizione source: `n4ze3m/dizione@8cd889e4de7be6bd1dd2e6891344a0729fa14dd4`.

The upstream tiny-voca JavaScript README and model source were fetched at the pinned tiny-voca commit. The JavaScript implementation is described by its publisher as a standalone browser-capable GGUF implementation. The JavaScript GGUF is listed upstream as approximately 7.99 MB; this is a publisher-reported size, not an Ecclesia-verified download or digest.

### Licence evidence and unresolved item

- The tiny-voca root `LICENSE` at the pinned revision was directly fetched and is Apache License 2.0.
- The dizione root `LICENSE` at the pinned revision was directly fetched and is Apache License 2.0.
- The tiny-voca model card explicitly states that `phonemizer/LICENSE.cmudict` and `phonemizer/LICENSE.homograph-data` are separate notices required for the derived phonemizer data.
- A third-party mirror identifies the first as Carnegie Mellon University's CMU Pronouncing Dictionary notice and the second as Apache License 2.0, and publishes file hashes. This is corroborating metadata only. The exact two official notice files were not directly retrieved and inspected in this review.

**No redistribution clearance is granted yet.** The project must retain both official notice files and their exact contents alongside any copied/packed phonemizer data. Before approving the bundle, retrieve the two files from the official model repository at the pinned model revision, compare their content hashes with independently obtained metadata, and verify the GGUF's embedded-file inventory. Do not use the moving `main` URL for a production model download.

### Suitability boundary

tiny-voca is English-only, with two fixed American English voices; its publisher reports synthetic-sounding limitations, errors on foreign names and unusual spellings, and no native streaming. It is therefore only a possible English KJV narrator. It cannot replace the Asante Twi/Twi Bible's existing narration/fallback path. Ecclesia must continue to use its current Android system TTS for unsupported languages and when the neural package is absent or fails.

### Step 2 decision

**Status remains IN PROGRESS.** The upstream source revisions are pinned for review and the main code licences are confirmed, but the exact phonemizer notices, model bundle hash, local GGUF integrity check, JavaScript runtime test and target-device audio/performance validation remain outstanding. Do not mark Step 2 complete or proceed to model-specific production installation until these gates pass.


## Step 2 evidence update — official notices and pinned JavaScript model — 17 December 2026

### 1. Official phonemizer licence notices inspected

The two files named by the tiny-voca model card have now been opened and their full notice text reviewed in the official Hugging Face repository:

- `phonemizer/LICENSE.cmudict`: Carnegie Mellon University copyright notice. It permits source and binary redistribution, subject to retaining the copyright/conditions/disclaimer and reproducing those notices in binary distributions.
- `phonemizer/LICENSE.homograph-data`: Apache License 2.0, including the standard redistribution and attribution requirements.
- The tiny-voca and dizione source repositories each carry a separate Apache-2.0 root licence.

The two phonemizer notices are not interchangeable with the model's root Apache licence. Any future redistribution of the packed GGUF or extracted phonemizer data must preserve both notices in the app's third-party notices/documentation. The notices have been inspected, but they have not yet been committed into Ecclesia because the model itself is not being shipped at this stage.

### 2. Exact JavaScript GGUF package identity

The official Hugging Face file page exposes the following Git-LFS/Xet metadata for `gguf/tiny-voca-js.gguf`:

- Immutable model repository commit: `1e73262226dbf4ef02e9df277e81aaa1db5ce16c`.
- File size: 7,988,384 bytes.
- Published SHA-256: `8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653`.

This provides an exact, immutable package identity and an official expected digest. It is not yet an independently verified local download. A new CI audit script now downloads this exact revision and rejects the package unless its SHA-256 matches. The resulting CI run must pass before the package-integrity gate is marked complete.

### 3. JavaScript prototype code review and smoke test

The pinned upstream JavaScript source was reviewed at `n4ze3m/tiny-voca@8ecb8f250ef9a7fea00a885662b80053e9de81ed`. The implementation:
- reads the packed GGUF and its embedded phonemizer files;
- supports the two fixed voices F2 and M2;
- phonemizes and synthesizes one utterance at a time;
- includes sentence splitting and WAV encoding helpers;
- is explicitly non-streaming at the model-call level, so Ecclesia must use a bounded sentence/verse queue rather than synthesize an entire chapter into one in-memory buffer.

A reproducible audit script has been added at `scripts/test-tiny-voca-prototype.sh`. It pins the source and model revisions, downloads and checks the model digest, retrieves both exact licence notices, runs both voices on a multi-sentence Bible-style sample, and checks that each output is valid 24 kHz mono PCM16 WAV. A dedicated feature-branch CI job runs this audit and preserves the test evidence as an artifact.

**Status:** source code review and test harness creation are complete. Runtime execution is awaiting the new CI job result. This host/CI smoke test will establish that the pinned prototype can generate audio; it is not a subjective listening-quality test or Android performance test.

### 4. Android device quality and performance

This gate cannot be truthfully completed by a source review or cloud CI build. It requires installing the isolated prototype on a representative physical Android phone and measuring:
- first-audio latency and real-time factor;
- peak app memory and CPU use;
- heat and battery drain during continuous reading;
- intelligibility/pronunciation for Bible names, places, numbers and verse references;
- interruption, resume and low-memory behaviour;
- fallback to the existing Android system TTS when the model is absent or fails.

No physical-device measurements are claimed. The existing system-TTS bridge remains the active fallback, and neural playback remains disabled.

### Updated Step 2 gate

- Official notice text inspection: **COMPLETE**.
- Exact model revision, size and expected SHA-256 recorded: **COMPLETE**.
- Independent model download/checksum and two-voice JavaScript smoke test: **CI VALIDATION PENDING**.
- Physical Android listening and performance test: **DEVICE VALIDATION PENDING**.

Step 2 remains **IN PROGRESS** until both pending validations pass. Do not enable neural playback, add the model to the production catalogue, merge to `main`, or publish a release APK based only on this audit.


## Step 2 CI smoke-test results — 17 December 2026

The new `tiny-voca-javascript-prototype-audit` job passed in workflow run #193 on commit `957ce7b7a236d144f4ab6f3542efdd2fa0ea1991`.

- Exact pinned GGUF download completed and SHA-256 matched: `8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653`.
- Both official phonemizer licence notices downloaded successfully at the pinned model revision and passed their expected licence-identifier checks.
- F2 generated 7.67 seconds of 24 kHz mono PCM16 audio in 1.75 seconds (4.4× real time) on the GitHub-hosted CI runner.
- M2 generated 6.68 seconds of 24 kHz mono PCM16 audio in 1.53 seconds (4.4× real time) on the GitHub-hosted CI runner.
- Model and phonemizer readiness measured 622 ms for F2 and 533 ms for M2 on that runner.
- Both WAV outputs passed RIFF/WAVE, PCM16, mono-channel, 24 kHz and non-empty-audio checks.
- Evidence artifact: `tiny-voca-prototype-audit`, artifact ID `17131771322`.

These figures are host-runner smoke-test observations only. They are not representative Android measurements, not a listening-quality score, and not a battery or thermal result. The model remains an English-only prototype candidate.

At the time this note was recorded, the same workflow's web/backend, Kitten archive audit, and tiny-voca prototype audit jobs had passed; Android debug build and sherpa-onnx AAR validation were still running.

**Revised Step 2 status:** official notice inspection, immutable model identity, independent checksum validation, and JavaScript host-runtime smoke test are complete. The only remaining validation gate is physical Android device testing for listening quality, latency, memory, CPU, heat, battery and playback stability. Step 2 must remain **IN PROGRESS** until that device gate is completed and reviewed.


## Ecclesia Phase 1 implementation progress — 17 December 2026

The initial English neural-narrator implementation now uses the pinned tiny-voca plain-JavaScript runtime rather than the Sherpa runtime. This is a deliberate compatibility choice: tiny-voca's GGUF includes its phonemizer tables, and the upstream JavaScript implementation runs without ONNX Runtime, WebAssembly, or an additional npm runtime dependency.

Pinned catalogue entry:
- Model ID: `tiny-voca-en-q8-js-v1`
- Source code revision: `8ecb8f250ef9a7fea00a885662b80053e9de81ed`
- Model revision: `1e73262226dbf4ef02e9df277e81aaa1db5ce16c`
- Model file: `gguf/tiny-voca-js.gguf`
- Size: 7,988,384 bytes
- SHA-256: `8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653`
- Voices: F2 and M2, American English, 24 kHz
- The model is not bundled in the base APK.

Implemented in the feature branch:
- Vendored the upstream JavaScript inference and dizione phonemizer sources under `src/vendor/tiny-voca/`, with the upstream Apache-2.0 licence.
- Added `BibleNeuralModelCatalog.kt` with the immutable URL, exact byte count, digest, source/model revisions and voice identifiers.
- Added `BibleNeuralModelBridge.kt` to expose asynchronous download, pause, delete and installation status to the trusted WebView.
- Added the `/models/` WebViewAssetLoader path, which serves only the installed, checksum-verified model from app-private storage.
- Added a dedicated worker that loads the model and synthesizes one Bible verse at a time, keeping chapter processing bounded rather than generating an entire chapter in memory.
- Added Bible UI controls for model download, Wi-Fi default/mobile-data opt-in, progress, removal, and F2/M2 voice selection.
- Added the Apache-2.0, CMU dictionary and homograph-data notices to the public app assets, and a CI assertion that all four notice files are copied into Android WebView assets.

Important boundaries:
- The model is English-only. It does not provide Asante Twi narration; the existing Android system-TTS fallback remains in place.
- The browser/WebView worker currently plays through Web Audio. Foreground-service, background and lock-screen playback are not yet implemented or verified.
- CI synthesis on a hosted runner is not a substitute for measuring latency, memory, heat, battery and pronunciation on the actual Samsung device.
- The Kitten Nano archive remains unselected because its bundled eSpeak-NG data requires additional licence/source review.

Phase 1 is still in progress. Do not mark model selection, playback integration or device testing complete until the latest Android/web CI results and the remaining runtime/device gates have been reviewed.
