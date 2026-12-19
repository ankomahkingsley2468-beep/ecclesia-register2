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
| Akan/Twi claims | FR-012 and P2 story | Separate language gate | T007 | Consistent |
| Regression and release controls | FR-010 and success measures | Existing app/signing preserved | T024–T029 | Consistent |

## Repository evidence checked

- React Bible reader and current UI: `src/components/OfflineBibleModule.tsx`.
- Current model worker: `src/workers/tinyVoca.worker.ts`.
- Existing Android model bridge, manager, model catalog, device TTS bridge, and media-session service were inspected.
- Android baseline and Sherpa AAR dependency were inspected in `android/app/build.gradle.kts`.
- Current optional TinyVoca model is 7,988,384 bytes and offers F2/M2 voice IDs.
- Existing model manager already verifies SHA-256 and keeps downloaded files in app-private storage.
- The Sherpa-ONNX AAR is linked by Gradle and built in CI, but the reviewed narration bridge does not demonstrate inference calls to it. Plan correctly treats integration as new work.
- Current device TTS uses Android TextToSpeech with Locale.US and remains a separate fallback.

## Findings and required decisions

1. **Kokoro/Sherpa-ONNX is the strongest first Android TTS prototype** based on official Android/Kotlin examples and 11 documented English speakers. It is not yet a production selection.
2. **F5-TTS official pretrained weights are excluded** from the app distribution plan under their current CC-BY-NC licence.
3. **Piper requires voice-by-voice review** because engine code and voice datasets have separate licence terms.
4. **MeloTTS and OpenVoice do not currently have a verified Android-native path in this repository.**
5. **OpenVoice remains research-only for own-voice cloning** until fully local execution, privacy, and target-phone feasibility are demonstrated.
6. **Twi is not a supported claim** for the selected English model candidates. It requires separate model evidence and native-speaker review.
7. The five initial projects are evaluation candidates, not a commitment to ship five models. Catalogue entries must be validated individually.

## Open gates before model-specific implementation

- Exact pinned Kokoro model package, asset inventory, licences, archive size, and SHA-256.
- Confirm Sherpa-ONNX AAR v1.13.8 API compatibility with that exact Kokoro model package.
- Physical-device performance and audio quality tests on supported ARM64 hardware.
- Native-speaker review for any future Twi voice.
- On-device feasibility proof for own-voice profile generation.

## Decision

The specification, clarification record, plan, task ordering, and quality checklist are internally consistent with the inspected repository. Proceed with the Kokoro Android prototype only after the exact model package is pinned and the target-device test plan is ready. Do not remove TinyVoca or device TTS. Do not start voice-profile implementation until the local-only feasibility gate passes.

## Tooling status

Spec Kit artifacts and workflow guidance are committed. The official Specify CLI bootstrap command has not been executed in this connected GitHub editing session because no local repository shell is available. The `.specify/README.md` records the official bootstrap procedure and cautions to review the generated diff.
