# Feature Specification: Direct Downloads, Faster Startup, and Responsive Dictation

## Scope
Repair four approved user-visible problems in the existing Ecclesia Register app: direct member APK sharing, misplaced/repeated secretary-note conflict warning, slow startup, and delayed live speech transcription.

## Requirements
- Shared member-app URLs must resolve to a public endpoint that redirects directly to the latest verified Android APK asset. Never share the SPA download landing page or a manifest URL. If no valid verified direct APK URL exists, fail clearly rather than silently sharing a misleading link.
- Preserve offline secretary-note edits and server versions. Do not suppress, discard, or overwrite conflicts. A conflict notice must be scoped to the relevant note/workspace context and remain actionable.
- On launch, show a valid cached authenticated workspace immediately when available while server session validation and refresh continue. Invalid sessions must still clear the authenticated UI; offline records remain intact.
- Reduce Android Whisper partial-transcription latency without introducing overlapping native inference jobs, dropping audio, or degrading final transcript integrity.
- Preserve all existing features, user data, Android package identity, ABI support, and permanent release signing identity.

## Acceptance Criteria
- Shared link opens a direct APK download after an HTTP redirect; no intermediate human-facing page.
- Invalid/missing/non-HTTPS/non-APK release URLs are not redirected.
- Existing cached workspace renders before a slow network auth/workspace response; 401 returns to sign-in.
- Live partial transcript arrives earlier than the previous four-second audio threshold; final transcript and pause/resume/stop remain correct.
- CI lint, web build, unit tests, Android release build, APK signature and package checks pass.
- Physical-device startup, download, and dictation checks are recorded separately from CI results.

## Additional Requirements — User Feedback Follow-up
- Android Secretary dictation must provide genuinely streaming, visible partial transcription while the user is speaking; lowering Whisper's batch-window interval alone does not satisfy this requirement.
- Trace and measure capture-to-visible-text latency. Evaluate a streaming on-device ASR engine (including Vosk and Sherpa-ONNX streaming models) against Whisper.cpp for accuracy, latency, offline operation, supported ABIs, licensing, memory and CPU on target devices.
- Support Ghanaian English with a tested configuration. Assess Akan/Twi separately; do not silently mislabel unsupported language recognition as supported.
- Show interim text promptly and reconcile revisions into a stable final transcript without reprocessing the entire growing recording on every update.
- Shared distribution must expose separately labelled Website, Open Ecclesia / Sign in, and Download Android app actions.
- The Open Ecclesia link must resolve the authenticated user's actual registered role and church permissions server-side; never trust role values supplied by the client or URL. Preserve existing member authentication and only add email/password where supported by the established account model.
- Website/open URLs and APK download URLs must be stable and version-independent. Previously shared canonical links must resolve to the current web application or the latest approved, verified APK at click time.
- The direct Android download route must redirect straight to the latest verified signed APK. Release publication updates the canonical latest pointer only after all checks and explicit deployment/release approval.
- All future Android and Windows release workflows must update release metadata/latest pointers in a controlled, atomic step after successful build, signature, package, checksum and artifact verification.

