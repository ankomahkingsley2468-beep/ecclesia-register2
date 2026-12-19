# Implementation Plan: AI Bible Narration

**Status:** Draft; subject to repository audit and model benchmark evidence.

## 1. Existing-System Constraints

- Repository is an established multi-platform application; this is a bounded enhancement, not a rewrite.
- The current Bible reader is `src/components/OfflineBibleModule.tsx`.
- The current reader contains a native neural-model API surface for status/install/pause/delete and media playback lifecycle methods. Audit its actual Android bridge and service implementation before adding a second download or playback path.
- The Android manifest currently declares `RECORD_AUDIO`, `FOREGROUND_SERVICE`, and `FOREGROUND_SERVICE_MEDIA_PLAYBACK`. Do not add permissions unless the selected design requires them.
- The repository has prior Sherpa-ONNX Android build work according to its build history. Inspect the exact checked-in integration and tests before deciding whether it can host any candidate model.
- Keep the Bible content/data layer independent of narration-engine choice.

## 2. Proposed Architecture

1. **Narrator catalogue:** versioned metadata describing each approved voice, model, licence, source, checksum, language, accent, size, runtime, and device requirements.
2. **Narration adapter interface:** a stable app-facing interface for availability, install state, preview, synthesis, stop, and cleanup. Implement device TTS and each supported neural runtime behind adapters.
3. **Model asset manager:** download to temporary storage, verify checksum, validate required files, atomically activate, report real progress, and delete safely.
4. **Playback coordinator:** serialize verse/chunk requests, handle pause/resume/stop, audio focus, app lifecycle, and fallback.
5. **Personal voice profile manager:** separate opt-in workflow for own-voice sample capture/import, local profile generation, secure local storage, preview, selection, and deletion. Do not expose raw embeddings or samples through analytics/logs.
6. **Bible UI:** retain existing controls and add narrator selection/download/profile management without blocking reading or changing Bible data behavior.

## 3. Model Evaluation Gate

Evaluate the five candidates against a common scorecard before selecting any for integration:

- Naturalness and intelligibility for Bible prose.
- English pronunciation of biblical names, verse references, numbers, and punctuation.
- Female and male voice availability and quality.
- Akan/Twi support, only if explicitly claimed.
- Android ARM64 runtime availability and compatibility with the current native stack.
- Offline operation and whether model setup requires network access.
- Model/voice download size, peak RAM, cold-start time, synthesis speed, battery/thermal impact.
- Model, code, and voice-data licence compatibility with app distribution.
- Maintenance activity, security posture, provenance, and reproducible downloads.

Do not assume all five candidates are deployable. A candidate that fails licensing or device constraints is rejected and documented. Keep TTS generation models distinct from voice-cloning/conversion systems.

## 4. Delivery Slices

### Slice A — Repository audit and evidence
- Trace current Bible Listen action through TypeScript bridge, Android Kotlin, playback service, and model storage.
- Identify current model files, runtime, download source, checksums, and existing tests.
- Confirm target Android SDK/minimum supported OS, ABI, memory/storage constraints.
- Produce a candidate comparison and a go/no-go recommendation for each model.
- No production code changes in this slice.

### Slice B — Stable narrator abstraction and fallback
- Introduce or refine a narrator adapter without breaking the existing device TTS route.
- Add unit tests for default selection, unavailable model, error fallback, stop, and state restoration.
- Keep the existing UI functional while no neural model is installed.

### Slice C — Downloadable narrator catalogue
- Add only model/voice entries that pass the evaluation gate.
- Implement verified download, progress, interruption recovery, activation, deletion, and offline checks.
- Test on a physical ARM64 Android device.

### Slice D — Voice profile feasibility and privacy
- Determine whether a suitable own-voice workflow can run on-device within target memory/storage/performance limits.
- Prototype only with the user's explicit consent; do not upload samples by default.
- Implement profile creation, preview, selection, and deletion only after feasibility and privacy checks pass.
- If on-device support is not feasible, present a documented limitation and do not silently fall back to cloud processing.

### Slice E — Quality assurance and convergence
- Regression-test Bible reading, notes, bookmarks, translations, and existing narration.
- Test airplane mode, corrupted/partial downloads, low storage, interruptions, audio focus, lifecycle, and deletion.
- Benchmark target device performance and record actual results.
- Run repository tests, type checks, and Android build; fix and rerun failures.
- Run Spec Kit convergence and close remaining gaps.

## 5. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Candidate runs on desktop but not Android | Require Android ARM64 prototype before acceptance |
| Model/voice licence unsuitable for distribution | Audit code, weights, and voice assets separately |
| Large downloads or memory pressure | Show sizes, benchmark RAM, download one selected voice at a time |
| Voice cloning requires cloud service | Default to local-only; no upload without separate explicit consent |
| Accent preservation is weaker than expected | Describe limits honestly and evaluate with consented samples |
| Twi support is incomplete | Do not advertise until validated with native-speaker review |
| Playback regressions | Keep adapter boundary, add fallback and lifecycle tests |
| Existing data or signing compatibility breaks | No schema/application identity/signing changes without necessity and review |

## 6. Release Boundaries

- Work only on `feature/spec-kit-ai-bible-narration` until separately approved.
- Do not merge to `main`, deploy, publish a public release, or distribute a signed release APK without explicit approval.
- A successful CI build does not replace physical-device audio testing.
