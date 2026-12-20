# Tasks

- [x] T001 Trace logo save request and determine why the current authenticated token is rejected.
- [x] T002 Implement safe, explicit session-expiry recovery in the logo settings flow without bypassing authorization.
- [x] T003 Implement Android document save bridge using a user-visible Downloads destination.
- [x] T004 Implement Android PrintManager bridge for Secretary notes.
- [x] T005 Wire PDF and DOCX exports to correct MIME types/extensions and native bridge; preserve browser fallback.
- [x] T006 Wire Print action to Android native print or browser print fallback.
- [x] T007 Add focused tests for valid PDF/DOCX output and print HTML escaping.
- [x] T008 Run typecheck, lint, full tests, and Android release build.
- [x] T009 Verify APK package ID, version code, permanent signing certificate, artifact, and scoped diff.

## Final verification
- CI web/backend: passed; 55 tests, 0 failures.
- Android debug build: passed for all configured ABIs.
- Android release build: passed; three signed ABI-specific APKs produced.
- Package: `org.ecclesiaregister.app`; version `1.0.2`; version code `3`.
- Signer SHA-256: `7e29e21b9fda9f4fac7def105e0c62355132675b44a5fc235e110f761d0c2314`, matching the established permanent release certificate.
- Temporary keystore and Firebase config files cleaned by CI.
- No merge, production deployment, or public release performed.
- Physical-device confirmation of logo reauthentication, Android Downloads visibility, and PrintManager UI remains a user-device validation step; no physical device was attached to CI.
