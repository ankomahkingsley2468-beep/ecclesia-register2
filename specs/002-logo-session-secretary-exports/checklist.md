# Verification Checklist

- [ ] No authentication bypass or token substitution.
- [ ] Expired sessions require a normal sign-in; no user data is removed.
- [ ] Successful logo save is reflected in the active church state and persists on reload.
- [ ] Existing logo upload, camera, crop, zoom and rotate remain functional.
- [ ] PDF opens as a PDF and contains the current note text.
- [ ] DOCX opens as an editable Word document and contains the current note text.
- [ ] Android PrintManager opens with the current note content.
- [ ] Browser/desktop downloads and printing still work.
- [ ] Existing secretary notes and dictation regression tests pass.
- [ ] Full test/typecheck/lint/Android build pass.
- [ ] Release APK package ID is org.ecclesiaregister.app.
- [ ] APK signature fingerprint matches the established permanent release certificate.
- [ ] Final diff contains only scoped changes and spec artifacts.
