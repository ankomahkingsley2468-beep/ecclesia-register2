# Implementation Plan

1. Trace release metadata and app share/download flows; implement a public verified-release redirect with strict HTTPS and .apk validation.
2. Point admin sharing, QR code, and public Android download action at the direct-download endpoint using the configured API base URL.
3. Warm the existing IndexedDB workspace cache before awaiting online session validation; keep 401 handling authoritative.
4. Reduce the Android Whisper partial window threshold and polling interval conservatively; retain serial inference and full final transcription.
5. Run lint, tests, web/Windows asset build, Android release build, ABI/package inspection, permanent-key signature verification, and artifact inspection.

No main merge, production deploy, unrelated refactor, schema migration, or new signing key.

## Follow-up Implementation Sequence
6. Profile the current Android Whisper capture-to-visible-text path on-device. Record baseline speech-to-first-text latency, partial cadence, final latency, CPU and memory; separate language accuracy from engine latency.
7. Prototype and benchmark at least one genuinely streaming on-device recognizer against the current Whisper.cpp engine. Validate Ghanaian English and Akan/Twi independently, offline operation, licensing, supported Android ABIs, and fallback behavior before selecting the engine.
8. Implement the selected streaming recognizer behind the existing speech-engine interface; stream interim hypotheses to Secretary note/minutes fields, reconcile revisions, and preserve final transcription, pause/resume/stop, and offline fallback.
9. Design canonical Website, Open Ecclesia / Sign in, and Download Android share actions. Implement server-authoritative role routing using existing authentication and church membership data.
10. Make /open and /download/android version-independent canonical routes. Ensure every historical canonical share link resolves at request time to the current website or latest approved signed APK, and update release metadata atomically after verified release publication.
11. Add regression tests for old-link resolution, release pointer changes, redirect safety, login role routing, unauthorized access, streaming latency/cadence, transcript reconciliation, and offline fallback.
12. Run CI and release verification, then perform measured physical-device tests. No production deployment, public release, or latest-pointer change without explicit approval.

The current Whisper threshold adjustment is a preliminary responsiveness change only; it is not accepted as completion of true live streaming dictation.
