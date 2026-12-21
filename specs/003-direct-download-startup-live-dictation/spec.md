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
