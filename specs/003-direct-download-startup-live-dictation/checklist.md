# Verification Checklist

- [ ] Public endpoint only redirects to latest verified HTTPS .apk asset.
- [ ] Missing, malformed, HTTP, manifest, and non-APK URLs fail safely.
- [ ] Admin share text, copy action, WhatsApp action, and QR all use the direct endpoint.
- [ ] Public download page Android action downloads the APK directly.
- [ ] Cached workspace appears before online validation when a cache exists.
- [ ] Expired session still clears user session and returns to sign-in without deleting local data.
- [ ] Whisper partial transcript latency improves and final transcript is complete.
- [ ] Pause, resume, stop, model verification and microphone release remain correct.
- [ ] All CI checks pass.
- [ ] Release APK uses the established permanent signing certificate and package ID.
- [ ] Physical-device performance and interaction tests are documented honestly.
- [ ] No main merge or production deployment occurred.
