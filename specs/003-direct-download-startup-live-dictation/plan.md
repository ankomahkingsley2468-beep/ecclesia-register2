# Implementation Plan

1. Trace release metadata and app share/download flows; implement a public verified-release redirect with strict HTTPS and .apk validation.
2. Point admin sharing, QR code, and public Android download action at the direct-download endpoint using the configured API base URL.
3. Warm the existing IndexedDB workspace cache before awaiting online session validation; keep 401 handling authoritative.
4. Reduce the Android Whisper partial window threshold and polling interval conservatively; retain serial inference and full final transcription.
5. Run lint, tests, web/Windows asset build, Android release build, ABI/package inspection, permanent-key signature verification, and artifact inspection.

No main merge, production deploy, unrelated refactor, schema migration, or new signing key.
