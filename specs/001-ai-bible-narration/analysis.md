# Spec Kit Analyze — AI Bible Narration

**Review type:** Artifact consistency and repository-evidence review  
**Status:** Initial analysis completed; implementation gate remains open.

## Cross-artifact consistency

| Requirement area | Specification | Plan | Tasks | Result |
|---|---|---|---|---|
| Preserve device TTS | FR-001 and P1 story | Existing TTS adapter retained | T009–T011 | Consistent |
| Keep current TinyVoca | Scope + FR-015 | Preserve during comparison | T003, T010–T011 | Consistent |
| Downloadable offline narrators | P1 story + FR-002–FR-005 | Catalogue, verified asset manager, Sherpa prototype | T013–T018 | Consistent |
| Model licensing/provenance | FR-011, FR-016 | Per-asset licence gate | T005, T008, T015 | Consistent |
| Own-voice profile | P1 story + FR-006–FR-007 | Separate local-first profile manager | T019–T023 | Consistent |
| No unapproved cloud upload | Clarifications + constitution | Local-only by default | T019–T023 | Consistent |
| Akan/Twi claims | P2 story | Separate language gate | T007 | Consistent |
| Regression and release controls | FR-010 and success measures | Existing app/signing preserved | T024–T029 | Consistent |

## Repository evidence checked

- Bible reader, TinyVoca worker, Android model bridge/manager/catalogue, device TTS bridge, and media-session service inspected.
- Current TinyVoca model is 7,988,384 bytes with F2/M2 voices.
- Existing installer verifies SHA-256 and stores models privately.
- Sherpa-ONNX AAR v1.13.8 is linked in Gradle. The upstream v1.13.8 C API header contains Kokoro, Kitten, and Supertonic TTS configuration structures; current Ecclesia narration bridge does not invoke Sherpa inference.
- Android baseline: minSdk 24, targetSdk 35, applicationId org.ecclesiaregister.app, ABI splits arm64-v8a/armeabi-v7a/x86_64.

## Model findings

1. Kitten Nano 0.8 INT8 is the strongest first mobile-size prototype: about 25 MB, eight male/female voices, Apache-2.0 model card, and Sherpa Android support.
2. Kokoro v0.19 is the quality comparison: 11 English voices and Apache-2.0 model card, but official FP32 model is about 330 MB plus phonemizer assets.
3. Supertonic 3 offers 31 languages and 10 speakers but the original repository is archived and its model card uses OpenRAIL terms.
4. Piper requires per-voice licensing review; MeloTTS has no confirmed Android-native integration path in this repo.
5. OpenVoice remains research-only for own-voice cloning until local Android feasibility is demonstrated. F5-TTS official pretrained weights are excluded under CC-BY-NC.
6. None of these reviewed candidates establishes Akan/Twi support.

## Phase 2 foundation added

- Added `src/services/bibleNarrationCoordinator.ts` with platform-neutral narrator metadata and deterministic default/selection/fallback resolution.
- Added focused tests for default device voice, ready AI voice selection, uninstalled-model fallback, unsupported-language fallback, and unavailable device fallback.
- The coordinator is not yet connected to the live Bible reader. These tests have not yet been executed because no CI workflow run is visible for the current draft PR.

## Open gates before model-specific implementation

- Exact pinned Kitten Nano and Kokoro packages, file inventories, licences, sizes, and SHA-256.
- Confirm Sherpa-ONNX v1.13.8 Kotlin API compatibility with exact model package layouts.
- Physical-device audio/performance tests on supported ARM64 hardware.
- Native-speaker review for any future Twi voice.
- On-device feasibility proof for own-voice profile generation.

## Decision

Proceed with Kitten Nano 0.8 INT8 as the first mobile prototype and Kokoro v0.19 as a quality comparator only after exact assets are pinned. Do not remove TinyVoca or device TTS. Do not start voice-profile implementation until the local-only feasibility gate passes.

## Tooling and validation status

Spec Kit artifacts and workflow guidance are committed. A model archive audit script and CI job have been added for Kitten Nano 0.8 INT8; the audit has not yet run and no archive checksum is claimed. A draft PR exists to the existing Bible feature branch; no workflow run is currently returned for its head commit. No automated tests or Android build are being claimed as passed. The official Specify CLI bootstrap has not been executed in this connected GitHub editing session because no local repository shell is available. The .specify/README.md records the official bootstrap procedure and warns to review generated changes.
