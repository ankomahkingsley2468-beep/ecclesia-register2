# Ecclesia Register Constitution

## 1. Preserve the Existing Product
- Extend the existing Ecclesia Register application; do not rebuild or replace it.
- Preserve church records, offline-first behavior, established role permissions, existing user workflows, and supported web, Android, and Windows targets.
- Preserve Android application ID `org.ecclesiaregister.app`, Windows identity `org.ecclesiaregister.desktop`, permanent release-signing compatibility, and existing CI secret names.
- Do not introduce destructive database migrations or silently discard user data.
- **Make the smallest change that satisfies the user's explicitly requested scope.** Do not redesign, refactor, remove, rename, or alter unrelated features, screens, data, configuration, dependencies, or workflows. Before editing, identify the exact files and behavior in scope; after editing, review the diff and revert unrelated changes.

## 2. Permanent Android Signing Identity — Non-Negotiable
- Ecclesia Register already has a user-established **permanent Android release keystore/key**. It is the only authorized signing identity for distributable Android update APKs.
- Preserve and reuse the existing permanent key and its GitHub Actions secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Never generate, substitute, rotate, replace, or silently fall back to a new keystore, debug key, or upload key.
- Never change `applicationId = org.ecclesiaregister.app`, package identity, or signing configuration as a workaround for an installation/signature conflict.
- Any APK intended to update an existing Ecclesia Register installation **must be built as a release APK signed with the existing permanent key**. A debug-signed APK is not an acceptable update build and must never be presented as the user's installable upgrade.
- If the permanent key or any required secret is unavailable, inaccessible, invalid, or cannot be verified, stop the release build and report the exact blocker. Do not generate a replacement key or deliver a debug APK as a substitute.
- Before distributing an update, verify the APK signature with `apksigner verify --print-certs` and compare its signer certificate SHA-256 fingerprint with the known permanent release certificate / a trusted prior release. A successful compile alone is not proof of signing compatibility.
- If Android reports “App not installed” or “Package conflicts with an existing package”, first investigate package ID, signing-certificate mismatch, version code, and APK variant. Do not tell the user to uninstall the existing app, clear app data, or sacrifice records as the default workaround.
- Keep keystore files, passwords, aliases, and private signing material out of Git and logs. Decode secrets only in the temporary CI workspace and clean them up even after failure.

## 3. Offline-First and Resilient
- Core Bible reading and the existing device text-to-speech option must continue to work without downloading an AI model.
- Optional narrator models must be downloadable, resumable where practical, integrity-checked, removable, and usable offline after installation.
- Network failures, unavailable models, low storage, and unsupported devices must produce clear recovery messages and safe fallback behavior.

## 4. Privacy, Consent, and User Control
- Personal voice creation is strictly for the user's own voice, with an explicit ownership/consent confirmation.
- Do not provide a feature for cloning another person without their informed permission.
- Prefer on-device recording, processing, and storage. Any unavoidable remote processing must be clearly disclosed and separately consented to before audio leaves the device.
- Voice recordings and derived voice profiles are private, never public by default, and must have a clear delete action that removes associated local files and metadata.
- Do not use personal voice data for model training or analytics.

## 5. Licensing and Supply-Chain Safety
- Verify the code, model-weight, and voice-data licences separately before packaging or offering downloads.
- Do not bundle or recommend assets whose terms prohibit the app's intended distribution or use.
- Download only from trusted official project or model-hosting sources; verify file size, checksum/signature where available, and reject corrupt downloads.
- Never commit model binaries, private recordings, credentials, or signing material to the repository.

## 6. Maintainable Architecture
- Reuse existing Bible, Android, audio, and model-download services where suitable.
- Keep narration engine adapters separate from the Bible reader UI and from model catalogue metadata.
- Avoid adding large runtime dependencies until device compatibility, package size, and maintenance cost are justified.
- Preserve stable APIs and isolate platform-specific behavior behind explicit interfaces.

## 7. Quality and Accessibility
- Test requirements, not merely whether a screen renders.
- Test offline playback, interruption/restart, audio focus, Android lifecycle, model download failure, low-storage behavior, and fallback to device TTS.
- Measure model size, startup time, generation speed, memory use, battery impact, and intelligibility on representative Android hardware.
- Provide clear labels, progress, preview controls, and accessible playback controls; never show fake or nonfunctional options.

## 8. Quality-Gated Delivery and Release Controls
- Run the repository's existing tests, type checks, and relevant Android build checks; add focused tests for new behavior.
- Fix failures and rerun affected checks before reporting completion.
- Work on feature branches. Do not merge to `main`, deploy production, publish a public release, or distribute a signed release APK without explicit user approval.
- Report what was actually tested and distinguish automated checks from physical-device validation.
- Never equate a successful debug build with a verified, permanently signed release/update APK.
