# Tasks

- [x] Inspect current share-link, release metadata, startup bootstrap, and Android Whisper pipeline.
- [x] Add verified direct APK redirect endpoint with HTTPS and APK-path validation.
- [x] Update administrator share URL and QR to use configured API base URL and direct endpoint.
- [x] Update public Android download action to use the direct endpoint.
- [x] Resolve the share endpoint against the configured API origin for Android WebView and browser builds.
- [x] Warm cached workspace while online session validation continues.
- [x] Scope Secretary-note conflict alerts to the Secretary workspace instead of displaying them on unrelated screens.
- [x] Reduce Android Whisper partial chunk threshold from four seconds to three seconds and poll twice as frequently.
- [x] Increment Android version to 1.0.3 / versionCode 4 for update compatibility.
- [x] Enable CI and permanent-key Android release workflow on this feature branch.
- [ ] Complete CI lint, tests, web build, Android build and artifact verification.
- [ ] Verify direct redirect against the configured production release URL.
- [ ] Test startup and dictation on physical Android hardware; record measurements.

## Follow-up Tasks — True Streaming Dictation and Stable Sharing
- [ ] Measure current Android Whisper speech-to-first-visible-text latency and partial update cadence on a physical device.
- [ ] Document that Whisper.cpp is segment/batch based and identify the exact capture, framing, inference, and UI latency contributors.
- [ ] Benchmark a streaming on-device ASR candidate against Whisper.cpp for Ghanaian English and Akan/Twi, offline operation, latency, accuracy, CPU, memory, licensing and all shipped Android ABIs.
- [ ] Select an engine only after benchmark results; retain Whisper/device fallback and existing microphone/session controls.
- [ ] Implement continuous interim transcript updates with stable text reconciliation and final transcript validation.
- [ ] Add separate Website, Open Ecclesia / Sign in, and Download Android app sharing actions with correct labels.
- [ ] Implement server-authoritative role-aware sign-in routing without client-controlled role selection; preserve existing member sign-in.
- [ ] Implement stable version-independent /open and /download/android routes.
- [ ] Ensure all previously shared canonical links resolve to the current website/latest approved APK after subsequent releases.
- [ ] Update Android/Windows release metadata and canonical latest pointers atomically after verified, explicitly approved release publication.
- [ ] Add automated tests for role routing, access control, old-link behavior, latest pointer changes, redirect validation and streaming transcript behavior.
- [ ] Record physical-device dictation and startup measurements; distinguish them from CI results.
- [ ] Obtain explicit approval before production deployment, public release publication, or changing the production latest-release pointer.
