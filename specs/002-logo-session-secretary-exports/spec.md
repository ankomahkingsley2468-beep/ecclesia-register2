# Feature Specification: Church Logo Session Recovery and Secretary Exports

## Status
Approved by the user on 2026-12-20. Scope is limited to the two reported failures.

## User stories
1. As an authorized church administrator, I can save a selected/captured/cropped church logo while my authenticated session is valid, and I receive an explicit safe reauthentication path when the server says the session has expired.
2. As a secretary, I can export the current note as a real PDF file.
3. As a secretary, I can export the current note as an editable DOCX file.
4. As a secretary using Android, I can open the native Android print flow for the current note; browser/desktop printing continues to work.

## Acceptance criteria
- Logo updates use the existing authenticated `/api/church/settings` route; no authentication bypass or public write endpoint is introduced.
- A 401 expired/invalid session is explained as a sign-in requirement, not treated as a successful save. No existing records or app data are cleared.
- On successful save, the current church state and logo preview update from the server response.
- PDF output is a valid PDF (application/pdf, .pdf); DOCX output is a valid OOXML document (correct DOCX MIME, .docx).
- Android native downloads are written through a user-visible Downloads destination; unsupported/older Android versions have a safe user-visible fallback.
- Android Print opens Android PrintManager using the current note content; browser/desktop print remains available.
- Note title, church identity, folder, and full note text are retained.
- Existing note save/edit/delete, dictation, logo camera/upload/crop/rotate, church settings, offline features, and all unrelated features remain unchanged.

## Constraints
- Minimal scope: only the files required for these two issues plus focused tests/spec artifacts.
- Preserve Android application ID `org.ecclesiaregister.app`, existing permanent signing identity, and all existing user data.
- Never bypass authentication or silently retry a write using a different user's session.
- No main merge, deployment, or release publication without separate explicit approval.
