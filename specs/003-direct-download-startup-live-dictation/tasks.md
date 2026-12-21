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
