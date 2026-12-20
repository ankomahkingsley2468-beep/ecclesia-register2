# Verification Checklist

- [x] No authentication bypass or token substitution.
- [x] Expired sessions require a normal sign-in; no user data is removed.
- [x] Successful logo save applies the authoritative server response and persists through the existing settings endpoint.
- [x] Existing logo upload, camera, crop, zoom and rotate code paths are preserved.
- [x] PDF exporter produces a valid PDF with application/pdf and .pdf.
- [x] DOCX exporter produces an OOXML ZIP package with the DOCX MIME type and .docx.
- [x] Android download bridge writes to Downloads/Ecclesia Register on Android 10+.
- [x] Android PrintManager bridge is registered and the Secretary Print action invokes it.
- [x] Browser/desktop download and print fallbacks are preserved.
- [x] Existing secretary note save/edit/delete and dictation code paths are preserved.
- [x] Typecheck, lint, web build, full tests, Android debug build, and Android release build passed.
- [x] Release APK package ID is org.ecclesiaregister.app.
- [x] Release APK version is 1.0.2, version code 3.
- [x] APK signature verifies and signer SHA-256 matches the established permanent release certificate.
- [x] Final code diff is limited to the approved logo-session/export repairs, required Android version increment, workflow branch triggers, and Spec Kit artifacts.
- [ ] Physical-device confirmation: reauthenticate after session expiry, save a logo, open both downloaded files, and complete an Android print job. CI had no physical Android device attached.
